import json
from datetime import timedelta
from unittest.mock import MagicMock

import apps.problems.models as problem_models
import pytest
from apps.accounts.models import User
from apps.problems.models import Problem, UserProblemProgress
from apps.submissions.models import Submission
from common.enums import ProblemDifficulty, ProgrammingLanguage, SubmissionStatus
from django.utils import timezone
from executor_config import ExecutorConfig
from repository import reap_stuck_submissions
from worker import SubmissionWorker


class _FakeKafkaMessage:
    def __init__(self, payload: bytes) -> None:
        self._payload = payload

    def value(self) -> bytes:
        return self._payload

    def error(self):
        return None


class _FakeKafkaConsumer:
    def __init__(self, messages: list[_FakeKafkaMessage]) -> None:
        self._messages = list(messages)
        self.committed: list[_FakeKafkaMessage] = []
        self.closed = False

    def poll(self, timeout: float = 1.0):
        return self._messages.pop(0) if self._messages else None

    def commit(self, message=None, asynchronous=False):
        self.committed.append(message)

    def close(self):
        self.closed = True


@pytest.mark.django_db
def test_worker_grades_submission_updates_retention_and_is_idempotent():
    user = User.objects.create_user(
        email="solver@example.com",
        password="valid-strong-pass-349!",
    )
    problem = Problem.objects.create(
        title="Add Two Numbers",
        slug="add-two-numbers",
        difficulty=ProblemDifficulty.MEDIUM,
        description="Print sum of two integers.",
        is_published=True,
    )
    problem_models.TestCase.objects.create(
        problem=problem,
        input="2 5\n",
        expected_output="7",
        is_sample=True,
    )
    problem_models.TestCase.objects.create(
        problem=problem,
        input="-3 10\n",
        expected_output="7",
        is_sample=False,
    )

    code = "a, b = map(int, input().split())\nprint(a + b)\n"
    submission = Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code=code,
        status=SubmissionStatus.QUEUED,
    )
    payload = json.dumps(
        {
            "submission_id": str(submission.id),
            "problem_id": problem.id,
            "language": "python",
            "code": code,
        }
    ).encode("utf-8")

    # Duplicate delivery + bad poison JSON message
    msg1 = _FakeKafkaMessage(payload)
    msg2_duplicate = _FakeKafkaMessage(payload)
    msg3_poison = _FakeKafkaMessage(b"{not-json")
    consumer = _FakeKafkaConsumer([msg1, msg2_duplicate, msg3_poison])
    dlq_producer = MagicMock()

    worker = SubmissionWorker(
        ExecutorConfig(),
        consumer=consumer,
        dlq_producer=dlq_producer,
    )
    processed = worker.run(max_messages=3)

    assert processed == 3
    assert len(consumer.committed) == 3
    assert consumer.closed is True

    submission.refresh_from_db()
    assert submission.status == SubmissionStatus.ACCEPTED
    assert submission.test_cases_passed == 2
    assert submission.total_test_cases == 2
    assert submission.execution_time_ms is not None and submission.execution_time_ms > 0
    assert submission.memory_usage_kb is not None and submission.memory_usage_kb > 0

    progress = UserProblemProgress.objects.get(user=user, problem=problem)
    assert progress.solve_count == 1  # duplicate message did NOT double-count
    assert progress.last_submission_id == submission.id

    # Poison message went to DLQ cleanly
    assert dlq_producer.produce.call_count == 1
    assert dlq_producer.flush.call_count == 1


@pytest.mark.django_db
def test_reaper_recovers_stale_running_submissions():
    user = User.objects.create_user(
        email="reap@example.com",
        password="valid-strong-pass-349!",
    )
    problem = Problem.objects.create(
        title="Echo",
        slug="echo",
        difficulty=ProblemDifficulty.EASY,
        description="Echo input.",
        is_published=True,
    )
    stale = Submission.objects.create(
        user=user,
        problem=problem,
        language=ProgrammingLanguage.PYTHON,
        code="print(input())",
        status=SubmissionStatus.RUNNING,
    )
    Submission.objects.filter(id=stale.id).update(
        updated_at=timezone.now() - timedelta(minutes=10)
    )

    count = reap_stuck_submissions(stale_seconds=180)
    assert count == 1
    stale.refresh_from_db()
    assert stale.status == SubmissionStatus.INTERNAL_ERROR
