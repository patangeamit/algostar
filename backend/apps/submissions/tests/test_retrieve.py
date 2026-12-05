import uuid

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.submissions.models import Submission
from common.enums import ProgrammingLanguage, SubmissionStatus


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def submission(db):
    return Submission.objects.create(
        problem_id=101,
        language=ProgrammingLanguage.PYTHON,
        code='print("Hello Algostar")',
        status=SubmissionStatus.QUEUED,
    )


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