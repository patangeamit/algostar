from dataclasses import dataclass
from datetime import timedelta

from apps.problems.models import TestCase
from apps.problems.retention import record_problem_solved
from apps.submissions.models import Submission
from common.enums import SubmissionStatus
from django.db import transaction
from django.utils import timezone
from grader import CaseSpec, GradingOutcome


@dataclass(frozen=True)
class ClaimedSubmission:
    id: str
    problem_id: int
    language: str
    code: str


def claim_submission(submission_id: str) -> ClaimedSubmission | None:
    """Atomically claim a PENDING or QUEUED submission by transitioning it to RUNNING."""
    with transaction.atomic():
        submission = (
            Submission.objects.select_for_update()
            .filter(
                id=submission_id,
                status__in=[SubmissionStatus.PENDING, SubmissionStatus.QUEUED],
            )
            .first()
        )
        if submission is None:
            return None
        submission.status = SubmissionStatus.RUNNING
        submission.save(update_fields=["status", "updated_at"])
        return ClaimedSubmission(
            id=str(submission.id),
            problem_id=submission.problem_id,
            language=submission.language,
            code=submission.code,
        )


def fetch_test_cases(problem_id: int) -> list[CaseSpec]:
    rows = TestCase.objects.filter(problem_id=problem_id).order_by("id")
    return [
        CaseSpec(
            input=row.input,
            expected_output=row.expected_output,
            is_sample=row.is_sample,
        )
        for row in rows
    ]


def persist_grading_outcome(submission_id: str, outcome: GradingOutcome) -> Submission:
    """Save final submission verdict and trigger spaced-repetition retention on ACCEPTED."""
    with transaction.atomic():
        submission = (
            Submission.objects.select_for_update()
            .select_related("problem")
            .get(id=submission_id)
        )
        submission.status = outcome.status
        submission.execution_time_ms = outcome.execution_time_ms
        submission.memory_usage_kb = outcome.memory_usage_kb
        submission.error_output = outcome.error_output
        submission.test_cases_passed = outcome.test_cases_passed
        submission.total_test_cases = outcome.total_test_cases
        submission.save(
            update_fields=[
                "status",
                "execution_time_ms",
                "memory_usage_kb",
                "error_output",
                "test_cases_passed",
                "total_test_cases",
                "updated_at",
            ]
        )
        if outcome.status == SubmissionStatus.ACCEPTED:
            record_problem_solved(submission)
        return submission


def mark_internal_error(submission_id: str, message: str) -> None:
    Submission.objects.filter(id=submission_id).update(
        status=SubmissionStatus.INTERNAL_ERROR,
        error_output=message[:4096],
        updated_at=timezone.now(),
    )


def reap_stuck_submissions(stale_seconds: int) -> int:
    """Recover submissions left in RUNNING longer than stale_seconds."""
    cutoff = timezone.now() - timedelta(seconds=stale_seconds)
    return Submission.objects.filter(
        status=SubmissionStatus.RUNNING,
        updated_at__lt=cutoff,
    ).update(
        status=SubmissionStatus.INTERNAL_ERROR,
        error_output="Execution timed out or worker restarted before completion.",
        updated_at=timezone.now(),
    )
