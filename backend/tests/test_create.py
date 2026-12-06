from unittest.mock import patch

import pytest
from apps.accounts.models import User
from apps.problems.models import Problem
from apps.submissions.models import Submission
from apps.submissions.producer import KafkaPublishError
from common.enums import ProgrammingLanguage, SubmissionStatus
from django.urls import reverse
from rest_framework.test import APIClient


@pytest.fixture
def api_client(db):
    client = APIClient()
    client.force_authenticate(
        user=User.objects.create_user(
            email="submitter@example.com",
            password="test-password-123",
        )
    )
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
def submission_payload(problem):
    return {
        "problem_id": problem.id,
        "language": ProgrammingLanguage.PYTHON,
        "code": 'print("Hello Algostar")',
    }


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_success(
    mock_publish,
    api_client,
    submission_payload,
):
    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 202

    submission = Submission.objects.get(
        id=response.data["id"]
    )

    assert submission.problem_id == submission_payload["problem_id"]
    assert submission.language == submission_payload["language"]
    assert submission.code == submission_payload["code"]
    assert submission.status == SubmissionStatus.QUEUED

    mock_publish.assert_called_once()

    published_event = mock_publish.call_args.args[0]

    assert published_event["submission_id"] == str(submission.id)
    assert published_event["problem_id"] == submission.problem_id
    assert published_event["language"] == submission.language
    assert published_event["code"] == submission.code


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_unsupported_language(
    mock_publish,
    api_client,
    submission_payload,
):
    submission_payload["language"] = "unsupported-language"

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 400
    assert not Submission.objects.exists()
    mock_publish.assert_not_called()


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
@pytest.mark.parametrize(
    "missing_field",
    ["problem_id", "language", "code"],
)
def test_create_submission_missing_fields(
    mock_publish,
    api_client,
    submission_payload,
    missing_field,
):
    submission_payload.pop(missing_field)

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 400
    assert not Submission.objects.exists()
    mock_publish.assert_not_called()


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_invalid_problem_id(
    mock_publish,
    api_client,
    submission_payload,
):
    submission_payload["problem_id"] = -1

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 400
    assert not Submission.objects.exists()
    mock_publish.assert_not_called()


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_kafka_failure(
    mock_publish,
    api_client,
    submission_payload,
):
    mock_publish.side_effect = KafkaPublishError(
        "Kafka unavailable"
    )

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 503

    submission = Submission.objects.get(
        id=response.data["submission_id"]
    )

    assert submission.status == SubmissionStatus.PENDING
    mock_publish.assert_called_once()


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_rejects_blank_whitespace_code(
    mock_publish,
    api_client,
    submission_payload,
):
    submission_payload["code"] = "   \n\t  "

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 400
    assert not Submission.objects.exists()
    mock_publish.assert_not_called()


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_rejects_oversized_code(
    mock_publish,
    api_client,
    submission_payload,
):
    submission_payload["code"] = "x" * 100_001

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 400
    assert not Submission.objects.exists()
    mock_publish.assert_not_called()


@pytest.mark.django_db
@patch("apps.submissions.views.publish_submission")
def test_create_submission_preserves_leading_and_trailing_whitespace(
    mock_publish,
    api_client,
    submission_payload,
):
    raw_code = "  print('indented')\n"
    submission_payload["code"] = raw_code

    response = api_client.post(
        reverse("submission-create"),
        submission_payload,
        format="json",
    )

    assert response.status_code == 202
    submission = Submission.objects.get(id=response.data["id"])
    assert submission.code == raw_code
    assert mock_publish.call_args.args[0]["code"] == raw_code
