from datetime import timedelta

from common.enums import ProblemDifficulty, SubmissionStatus
from django.db import transaction
from django.utils import timezone

RETENTION_DAYS_BY_DIFFICULTY = {
    ProblemDifficulty.EASY: 20,
    ProblemDifficulty.MEDIUM: 12,
    ProblemDifficulty.HARD: 7,
}


def get_retention_days(difficulty: str) -> int:
    return RETENTION_DAYS_BY_DIFFICULTY.get(difficulty, 7)


def record_problem_solved(submission, solved_at=None):
    """Record an ACCEPTED submission in UserProblemProgress idempotently."""
    if submission.status != SubmissionStatus.ACCEPTED:
        return None

    from .models import UserProblemProgress

    timestamp = solved_at or timezone.now()
    retention_days = get_retention_days(submission.problem.difficulty)
    expires_at = timestamp + timedelta(days=retention_days)

    with transaction.atomic():
        progress, created = (
            UserProblemProgress.objects.select_for_update().get_or_create(
                user_id=submission.user_id,
                problem_id=submission.problem_id,
                defaults={
                    "last_solved_at": timestamp,
                    "expires_at": expires_at,
                    "solve_count": 1,
                    "last_submission": submission,
                },
            )
        )
        if not created:
            if progress.last_submission_id == submission.id:
                return progress
            progress.last_solved_at = timestamp
            progress.expires_at = expires_at
            progress.solve_count += 1
            progress.last_submission = submission
            progress.save(
                update_fields=[
                    "last_solved_at",
                    "expires_at",
                    "solve_count",
                    "last_submission",
                    "updated_at",
                ]
            )

    return progress
