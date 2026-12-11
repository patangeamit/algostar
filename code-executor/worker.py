import json
import logging
import signal
import time
import traceback

from confluent_kafka import Consumer, KafkaError, Producer
from django.db import OperationalError, close_old_connections, connection
from executor_config import ExecutorConfig
from grader import grade_submission_code
from repository import (
    claim_submission,
    fetch_test_cases,
    mark_internal_error,
    persist_grading_outcome,
    reap_stuck_submissions,
)
from sandbox import SandboxRunner, build_sandbox_runner

logger = logging.getLogger("algostar.code_executor")


class SubmissionWorker:
    """Kafka consumer loop that claims, grades, persists, and commits submissions."""

    def __init__(
        self,
        cfg: ExecutorConfig,
        *,
        runner: SandboxRunner | None = None,
        consumer=None,
        dlq_producer=None,
    ) -> None:
        self.cfg = cfg
        self.runner = runner or build_sandbox_runner(
            cfg.sandbox_mode, nsjail_path=cfg.nsjail_path
        )
        self._consumer = consumer
        self._dlq_producer = dlq_producer
        self._running = True
        self._last_reap = 0.0

    def _get_consumer(self):
        if self._consumer is None:
            self._consumer = Consumer(
                {
                    "bootstrap.servers": self.cfg.kafka_bootstrap_servers,
                    "group.id": self.cfg.kafka_group_id,
                    "enable.auto.commit": False,
                    "auto.offset.reset": "earliest",
                    "max.poll.interval.ms": self.cfg.kafka_max_poll_interval_ms,
                }
            )
            self._consumer.subscribe([self.cfg.kafka_topic])
        return self._consumer

    def _get_dlq_producer(self):
        if self._dlq_producer is None:
            self._dlq_producer = Producer(
                {
                    "bootstrap.servers": self.cfg.kafka_bootstrap_servers,
                    "client.id": "algostar-executor-dlq",
                }
            )
        return self._dlq_producer

    def _publish_dlq(self, raw_payload: str, reason: str, submission_id: str | None) -> None:
        try:
            producer = self._get_dlq_producer()
            envelope = json.dumps(
                {
                    "submission_id": submission_id,
                    "reason": reason,
                    "raw_payload": raw_payload,
                }
            )
            producer.produce(
                topic=self.cfg.kafka_dlq_topic,
                key=submission_id or "invalid",
                value=envelope,
            )
            producer.flush(5)
        except Exception:
            logger.exception("Failed publishing poison submission to DLQ")

    def process_payload(self, raw_value: bytes | str) -> bool:
        """Process one Kafka submission payload. Returns True once safe to commit offset."""
        raw_text = (
            raw_value.decode("utf-8", errors="replace")
            if isinstance(raw_value, (bytes, bytearray))
            else str(raw_value)
        )
        try:
            event = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            logger.error("Malformed JSON payload from Kafka: %s", exc)
            self._publish_dlq(raw_text, f"Malformed JSON: {exc}", None)
            return True

        submission_id = str(event.get("submission_id") or "").strip()
        if not submission_id:
            logger.error("Submission event missing submission_id: %s", raw_text[:200])
            self._publish_dlq(raw_text, "Missing submission_id", None)
            return True

        for attempt in range(1, 4):
            try:
                if not connection.in_atomic_block:
                    close_old_connections()
                claimed = claim_submission(submission_id)
                if claimed is None:
                    logger.info(
                        "Skipping submission %s (already claimed or terminal)",
                        submission_id,
                    )
                    return True

                test_cases = fetch_test_cases(claimed.problem_id)
                outcome = grade_submission_code(
                    submission_id=claimed.id,
                    language=claimed.language,
                    code=claimed.code,
                    test_cases=test_cases,
                    runner=self.runner,
                    cfg=self.cfg,
                )
                persist_grading_outcome(claimed.id, outcome)
                logger.info(
                    "Graded submission %s: status=%s passed=%d/%d time_ms=%s mem_kb=%s",
                    claimed.id,
                    outcome.status,
                    outcome.test_cases_passed,
                    outcome.total_test_cases,
                    outcome.execution_time_ms,
                    outcome.memory_usage_kb,
                )
                return True
            except OperationalError as exc:
                logger.warning(
                    "Transient DB error on %s (attempt %d/3): %s",
                    submission_id,
                    attempt,
                    exc,
                )
                if not connection.in_atomic_block:
                    connection.close()
                if attempt < 3:
                    time.sleep(0.5 * attempt)
                    continue
                self._publish_dlq(raw_text, f"DB error after retries: {exc}", submission_id)
                return True
            except Exception as exc:
                logger.exception("Fatal error grading submission %s", submission_id)
                try:
                    mark_internal_error(submission_id, str(exc))
                except Exception:
                    logger.exception("Failed marking INTERNAL_ERROR on %s", submission_id)
                self._publish_dlq(
                    raw_text,
                    f"{type(exc).__name__}: {exc}\n{traceback.format_exc()[-1000:]}",
                    submission_id,
                )
                return True

        return True

    def maybe_reap(self) -> int:
        now = time.monotonic()
        if now - self._last_reap < self.cfg.reaper_interval_seconds:
            return 0
        self._last_reap = now
        try:
            if not connection.in_atomic_block:
                close_old_connections()
            reaped = reap_stuck_submissions(self.cfg.reaper_stale_seconds)
            if reaped:
                logger.warning("Reaped %d stuck RUNNING submission(s)", reaped)
            return reaped
        except Exception:
            logger.exception("Error while reaping stuck submissions")
            return 0

    def stop(self, *_args) -> None:
        logger.info("Shutdown signal received; draining after current job...")
        self._running = False

    def run(self, max_messages: int | None = None) -> int:
        consumer = self._get_consumer()
        processed = 0

        signal.signal(signal.SIGINT, self.stop)
        signal.signal(signal.SIGTERM, self.stop)

        logger.info(
            "Code executor listening on topic=%s group=%s brokers=%s sandbox=%s",
            self.cfg.kafka_topic,
            self.cfg.kafka_group_id,
            self.cfg.kafka_bootstrap_servers,
            self.cfg.sandbox_mode,
        )

        try:
            while self._running:
                self.maybe_reap()
                msg = consumer.poll(1.0)
                if msg is None:
                    continue
                if msg.error():
                    if msg.error().code() == KafkaError._PARTITION_EOF:
                        continue
                    logger.error("Kafka consumer error: %s", msg.error())
                    continue

                if self.process_payload(msg.value()):
                    consumer.commit(message=msg, asynchronous=False)
                processed += 1
                if max_messages is not None and processed >= max_messages:
                    break
        finally:
            try:
                consumer.close()
            except Exception:
                logger.exception("Error closing Kafka consumer")

        return processed
