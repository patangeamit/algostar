from datetime import timedelta

import pytest
from apps.accounts.models import User
from apps.problems.models import Problem, UserProblemProgress
from apps.problems.retention import RETENTION_DAYS_BY_DIFFICULTY, record_problem_solved
from apps.submissions.models import Submission
from common.enums import ProblemDifficulty, ProgrammingLanguage, SubmissionStatus
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient


@pytest.fixture
def user(db):
    return User.objects.create_user(
        email="retention@example.com",
        password="valid-strong-pass-349!",
    )


@pytest.fixture
def other_user(db):
    return User.objects.create_user(
        email="other-retention@example.com",
        password="valid-strong-pass-349!",
    )


@pytest.fixture
def api_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def problems_by_difficulty(db):
    easy = Problem.objects.create(
        title="Easy Task",
        slug="easy-task",
        description="Easy.",
        difficulty=ProblemDifficulty.EASY,
        is_published=True,
    )
    medium = Problem.objects.create(
        title="Medium Task",
        slug="medium-task",
        description="Medium.",
        difficulty=ProblemDifficulty.MEDIUM,
        is_published=True,
    )
    hard = Problem.objects.create(
        title="Hard Task",
        slug="hard-task",
        description="Hard.",
        difficulty=ProblemDifficulty.HARD,
        is_published=True,
    )
    return {"EASY": easy, "MEDIUM": medium, "HARD": hard}


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("difficulty", "expected_days"),
    [
        (ProblemDifficulty.EASY, 20),
        (ProblemDifficulty.MEDIUM, 12),
        (ProblemDifficulty.HARD, 7),
    ],
)
def test_record_problem_solved_uses_difficulty_retention_days(
    user,
    problems_by_difficulty,
    difficulty,
    expected_days,
):
    assert RETENTION_DAYS_BY_DIFFICULTY[difficulty] == expected_days
    problem = problems_by_difficulty[difficulty]
    solved_at = timezone.now()
    submission = Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code="print(1)",
        status=SubmissionStatus.ACCEPTED,
    )

    progress = record_problem_solved(submission, solved_at=solved_at)

    assert progress is not None
    assert progress.solve_count == 1
    assert progress.last_solved_at == solved_at
    assert progress.expires_at == solved_at + timedelta(days=expected_days)


@pytest.mark.django_db
def test_record_problem_solved_is_idempotent_and_keeps_fixed_interval_on_resolve(
    user,
    problems_by_difficulty,
):
    problem = problems_by_difficulty[ProblemDifficulty.MEDIUM]
    t1 = timezone.now() - timedelta(days=15)
    sub1 = Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code="print(1)",
        status=SubmissionStatus.ACCEPTED,
    )
    progress = record_problem_solved(sub1, solved_at=t1)
    assert progress.solve_count == 1

    # Reprocessing same submission must not increment solve_count
    progress_again = record_problem_solved(sub1, solved_at=t1)
    assert progress_again.solve_count == 1

    # Re-solving with a new submission uses the same fixed 12-day interval
    t2 = timezone.now()
    sub2 = Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code="print(2)",
        status=SubmissionStatus.ACCEPTED,
    )
    updated = record_problem_solved(sub2, solved_at=t2)
    assert updated.solve_count == 2
    assert updated.last_solved_at == t2
    assert updated.expires_at == t2 + timedelta(days=12)


@pytest.mark.django_db
def test_record_problem_solved_ignores_non_accepted_submissions(
    user,
    problems_by_difficulty,
):
    submission = Submission.objects.create(
        user=user,
        problem=problems_by_difficulty[ProblemDifficulty.EASY],
        language=ProgrammingLanguage.PYTHON,
        code="print(1)",
        status=SubmissionStatus.WRONG_ANSWER,
    )

    assert record_problem_solved(submission) is None
    assert not UserProblemProgress.objects.exists()


@pytest.mark.django_db
def test_problems_api_exposes_and_filters_retention_states(
    api_client,
    user,
    other_user,
    problems_by_difficulty,
):
    now = timezone.now()
    easy = problems_by_difficulty[ProblemDifficulty.EASY]
    medium = problems_by_difficulty[ProblemDifficulty.MEDIUM]
    hard = problems_by_difficulty[ProblemDifficulty.HARD]

    # Easy is actively SOLVED (expires in 10 days)
    UserProblemProgress.objects.create(
        user=user,
        problem=easy,
        last_solved_at=now - timedelta(days=10),
        expires_at=now + timedelta(days=10),
        solve_count=1,
    )
    # Medium is DUE (expired 2 days ago)
    UserProblemProgress.objects.create(
        user=user,
        problem=medium,
        last_solved_at=now - timedelta(days=14),
        expires_at=now - timedelta(days=2),
        solve_count=1,
    )
    # Hard is UNSOLVED for user, even though other_user solved it
    UserProblemProgress.objects.create(
        user=other_user,
        problem=hard,
        last_solved_at=now,
        expires_at=now + timedelta(days=7),
        solve_count=1,
    )

    list_res = api_client.get(reverse("problem-list"))
    assert list_res.status_code == 200
    by_slug = {item["slug"]: item for item in list_res.data["results"]}
    assert by_slug["easy-task"]["retention"]["status"] == "SOLVED"
    assert by_slug["easy-task"]["retention"]["days_remaining"] == 10
    assert by_slug["medium-task"]["retention"]["status"] == "DUE"
    assert by_slug["medium-task"]["retention"]["days_remaining"] == 0
    assert by_slug["hard-task"]["retention"]["status"] == "UNSOLVED"
    assert by_slug["hard-task"]["retention"]["retention_days"] == 7

    solved_res = api_client.get(reverse("problem-list"), {"retention": "solved"})
    assert [p["slug"] for p in solved_res.data["results"]] == ["easy-task"]

    due_res = api_client.get(reverse("problem-list"), {"retention": "due"})
    assert [p["slug"] for p in due_res.data["results"]] == ["medium-task"]

    unsolved_res = api_client.get(reverse("problem-list"), {"retention": "unsolved"})
    assert [p["slug"] for p in unsolved_res.data["results"]] == ["hard-task"]

    ordered_res = api_client.get(reverse("problem-list"), {"ordering": "expires_at"})
    assert [p["slug"] for p in ordered_res.data["results"]] == [
        "medium-task",
        "easy-task",
        "hard-task",
    ]

    bad_filter = api_client.get(reverse("problem-list"), {"retention": "invalid"})
    assert bad_filter.status_code == 400


@pytest.mark.django_db
def test_retention_summary_requires_auth_and_returns_counts(
    api_client,
    user,
    problems_by_difficulty,
):
    unauth = APIClient().get(reverse("problem-retention-summary"))
    assert unauth.status_code == 401

    now = timezone.now()
    UserProblemProgress.objects.create(
        user=user,
        problem=problems_by_difficulty[ProblemDifficulty.EASY],
        last_solved_at=now - timedelta(days=1),
        expires_at=now + timedelta(days=19),
        solve_count=1,
    )
    UserProblemProgress.objects.create(
        user=user,
        problem=problems_by_difficulty[ProblemDifficulty.HARD],
        last_solved_at=now - timedelta(days=8),
        expires_at=now - timedelta(days=1),
        solve_count=1,
    )

    res = api_client.get(reverse("problem-retention-summary"))
    assert res.status_code == 200
    assert res.data["total_problems"] == 3
    assert res.data["solved_count"] == 1
    assert res.data["due_count"] == 1
    assert res.data["unsolved_count"] == 1
    assert res.data["retention_rate"] == 50.0
    assert res.data["retention_days_by_difficulty"] == {
        "EASY": 20,
        "MEDIUM": 12,
        "HARD": 7,
    }


@pytest.mark.django_db
def test_grade_submission_command_records_retention(user, problems_by_difficulty):
    hard = problems_by_difficulty[ProblemDifficulty.HARD]
    sub = Submission.objects.create(
        user=user,
        problem=hard,
        language=ProgrammingLanguage.PYTHON,
        code="print(42)",
        status=SubmissionStatus.QUEUED,
    )

    call_command("grade_submission", str(sub.id), status=SubmissionStatus.ACCEPTED)

    sub.refresh_from_db()
    assert sub.status == SubmissionStatus.ACCEPTED
    progress = UserProblemProgress.objects.get(user=user, problem=hard)
    assert progress.solve_count == 1
    assert progress.last_submission_id == sub.id
