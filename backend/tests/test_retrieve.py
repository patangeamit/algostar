import uuid

import pytest
from apps.accounts.models import User
from apps.problems.models import Problem
from apps.submissions.models import Submission
from common.enums import ProgrammingLanguage, SubmissionStatus
from django.urls import reverse
from rest_framework.test import APIClient


@pytest.fixture
def user(db):
    return User.objects.create_user(
        email="reader@example.com",
        password="test-password-123",
    )


@pytest.fixture
def api_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def problem(db):
    return Problem.objects.create(
        title="Two Sum",
        slug="two-sum",
        description="Return two numbers that add up to the target.",
        difficulty="EASY",
        is_published=True,
    )


@pytest.fixture
def submission(user, problem):
    return Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code='print("Hello Algostar")',
        status=SubmissionStatus.QUEUED,
    )


@pytest.mark.django_db
def test_retrieve_another_users_submission_is_not_found(api_client, submission):
    other_user = User.objects.create_user(
        email="other-reader@example.com",
        password="test-password-123",
    )
    api_client.force_authenticate(user=other_user)

    response = api_client.get(
        reverse(
            "submission-detail",
            kwargs={"submission_id": submission.id},
        )
    )

    assert response.status_code == 404


@pytest.mark.django_db
def test_retrieve_submission_success(api_client, submission):
    response = api_client.get(
        reverse(
            "submission-detail",
            kwargs={"submission_id": submission.id},
        )
    )

    assert response.status_code == 200
    assert response.data["id"] == str(submission.id)
    assert response.data["problem_id"] == submission.problem_id
    assert response.data["language"] == submission.language
    assert response.data["status"] == SubmissionStatus.QUEUED

    # Source code should not be exposed by the detail endpoint.
    assert "code" not in response.data


@pytest.mark.django_db
def test_retrieve_nonexistent_submission(api_client):
    response = api_client.get(
        reverse(
            "submission-detail",
            kwargs={"submission_id": uuid.uuid4()},
        )
    )

    assert response.status_code == 404


@pytest.mark.django_db
def test_submission_history_filters_by_problem_and_status(
    api_client,
    user,
    problem,
    submission,
):
    Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code="print('accepted')",
        status=SubmissionStatus.ACCEPTED,
        test_cases_passed=3,
        total_test_cases=3,
    )
    other_user = User.objects.create_user(
        email="another-user@example.com",
        password="test-password-123",
    )
    Submission.objects.create(
        user=other_user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code="print('not mine')",
        status=SubmissionStatus.QUEUED,
    )

    response = api_client.get(
        reverse("submission-create"),
        {"problem_id": problem.id, "status": SubmissionStatus.ACCEPTED},
    )

    assert response.status_code == 200
    assert response.data["count"] == 1
    assert response.data["results"][0]["id"] != str(submission.id)
    assert response.data["results"][0]["status"] == SubmissionStatus.ACCEPTED
    assert response.data["results"][0]["test_cases_passed"] == 3
