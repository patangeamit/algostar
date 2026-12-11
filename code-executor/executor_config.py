import os
from dataclasses import dataclass


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    return int(raw) if raw is not None and raw.strip() != "" else default


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    return float(raw) if raw is not None and raw.strip() != "" else default


@dataclass(frozen=True)
class ExecutorConfig:
    kafka_bootstrap_servers: str = "localhost:9092"
    kafka_topic: str = "algostar.submissions.v1"
    kafka_dlq_topic: str = "algostar.submissions.dlq.v1"
    kafka_group_id: str = "algostar-grader-workers"
    kafka_max_poll_interval_ms: int = 180_000
    sandbox_mode: str = "subprocess"  # "subprocess" (dev/macOS) or "nsjail" (Linux prod)
    nsjail_path: str = "nsjail"
    compile_timeout_s: float = 10.0
    run_timeout_s: float = 2.0
    java_run_timeout_s: float = 3.0
    memory_limit_mb: int = 256
    compile_memory_limit_mb: int = 512
    max_output_bytes: int = 65_536
    max_error_chars: int = 4_096
    reaper_stale_seconds: int = 180
    reaper_interval_seconds: int = 60

    @classmethod
    def from_env(cls) -> "ExecutorConfig":
        return cls(
            kafka_bootstrap_servers=os.environ.get(
                "KAFKA_BOOTSTRAP_SERVERS", "localhost:9092"
            ),
            kafka_topic=os.environ.get(
                "KAFKA_SUBMISSIONS_TOPIC", "algostar.submissions.v1"
            ),
            kafka_dlq_topic=os.environ.get(
                "KAFKA_DLQ_TOPIC", "algostar.submissions.dlq.v1"
            ),
            kafka_group_id=os.environ.get(
                "KAFKA_GROUP_ID", "algostar-grader-workers"
            ),
            kafka_max_poll_interval_ms=_env_int(
                "KAFKA_MAX_POLL_INTERVAL_MS", 180_000
            ),
            sandbox_mode=os.environ.get("EXECUTOR_SANDBOX", "subprocess")
            .strip()
            .lower(),
            nsjail_path=os.environ.get("NSJAIL_PATH", "nsjail"),
            compile_timeout_s=_env_float("EXECUTOR_COMPILE_TIMEOUT_S", 10.0),
            run_timeout_s=_env_float("EXECUTOR_RUN_TIMEOUT_S", 2.0),
            java_run_timeout_s=_env_float("EXECUTOR_JAVA_RUN_TIMEOUT_S", 3.0),
            memory_limit_mb=_env_int("EXECUTOR_MEMORY_LIMIT_MB", 256),
            compile_memory_limit_mb=_env_int(
                "EXECUTOR_COMPILE_MEMORY_LIMIT_MB", 512
            ),
            max_output_bytes=_env_int("EXECUTOR_MAX_OUTPUT_BYTES", 65_536),
            max_error_chars=_env_int("EXECUTOR_MAX_ERROR_CHARS", 4_096),
            reaper_stale_seconds=_env_int("EXECUTOR_REAPER_STALE_SECONDS", 180),
            reaper_interval_seconds=_env_int(
                "EXECUTOR_REAPER_INTERVAL_SECONDS", 60
            ),
        )
