import argparse
import logging
import sys

from bootstrap import setup_django


def configure_logging(level: str) -> None:
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        stream=sys.stdout,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="AlgoStar Kafka Code Executor Worker")
    parser.add_argument(
        "--max-messages",
        type=int,
        default=None,
        help="Exit cleanly after processing N Kafka messages (useful for smoke tests).",
    )
    parser.add_argument(
        "--log-level",
        default="INFO",
        help="Logging level (DEBUG, INFO, WARNING, ERROR).",
    )
    args = parser.parse_args(argv)

    configure_logging(args.log_level)
    setup_django()

    from executor_config import ExecutorConfig
    from worker import SubmissionWorker

    cfg = ExecutorConfig.from_env()
    worker = SubmissionWorker(cfg)
    worker.run(max_messages=args.max_messages)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
