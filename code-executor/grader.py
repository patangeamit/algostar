import tempfile
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

from comparator import (
    format_runtime_failure,
    format_wrong_answer_detail,
    normalize_output,
    truncate_text,
)
from executor_config import ExecutorConfig
from sandbox import SandboxRunner
from toolchains import get_toolchain


@dataclass(frozen=True)
class CaseSpec:
    input: str
    expected_output: str
    is_sample: bool = False


@dataclass(frozen=True)
class GradingOutcome:
    status: str
    execution_time_ms: int | None
    memory_usage_kb: int | None
    error_output: str
    test_cases_passed: int
    total_test_cases: int


def grade_submission_code(
    *,
    submission_id: str,
    language: str,
    code: str,
    test_cases: Iterable[CaseSpec],
    runner: SandboxRunner,
    cfg: ExecutorConfig,
) -> GradingOutcome:
    """Compile once and run sequentially (fail-fast) across test cases."""
    cases = list(test_cases)
    total = len(cases)
    if total == 0:
        return GradingOutcome(
            status="INTERNAL_ERROR",
            execution_time_ms=None,
            memory_usage_kb=None,
            error_output="Problem has no test cases configured.",
            test_cases_passed=0,
            total_test_cases=0,
        )

    toolchain = get_toolchain(language, cfg)

    with tempfile.TemporaryDirectory(prefix=f"algostar-{submission_id[:8]}-") as tmp:
        work_dir = Path(tmp)
        (work_dir / toolchain.source_filename).write_text(code, encoding="utf-8")

        if toolchain.compile_cmd is not None:
            compile_res = runner.run(
                toolchain.compile_cmd,
                cwd=work_dir,
                stdin_data="",
                timeout_s=cfg.compile_timeout_s,
                memory_limit_mb=cfg.compile_memory_limit_mb,
                max_output_bytes=cfg.max_output_bytes,
                max_pids=64,
                use_memory_rlimit=False,
            )
            if compile_res.timed_out or compile_res.exit_code != 0:
                msg = compile_res.stderr.strip() or compile_res.stdout.strip()
                if compile_res.timed_out and not msg:
                    msg = "Compilation timed out."
                return GradingOutcome(
                    status="COMPILATION_ERROR",
                    execution_time_ms=None,
                    memory_usage_kb=None,
                    error_output=truncate_text(msg, max_chars=cfg.max_error_chars),
                    test_cases_passed=0,
                    total_test_cases=total,
                )

        passed = 0
        max_time_ms = 0
        max_mem_kb = 0

        for idx, case in enumerate(cases, start=1):
            run_res = runner.run(
                toolchain.run_cmd,
                cwd=work_dir,
                stdin_data=case.input,
                timeout_s=toolchain.run_timeout_s,
                memory_limit_mb=cfg.memory_limit_mb,
                max_output_bytes=cfg.max_output_bytes,
                max_pids=toolchain.max_pids,
                use_memory_rlimit=toolchain.use_memory_rlimit,
            )
            max_time_ms = max(max_time_ms, run_res.duration_ms)
            max_mem_kb = max(max_mem_kb, run_res.memory_usage_kb)

            if run_res.memory_exceeded:
                return GradingOutcome(
                    status="MEMORY_LIMIT_EXCEEDED",
                    execution_time_ms=max_time_ms,
                    memory_usage_kb=max_mem_kb,
                    error_output=format_runtime_failure(
                        "MEMORY_LIMIT_EXCEEDED",
                        idx,
                        is_sample=case.is_sample,
                        stderr=run_res.stderr,
                        max_chars=cfg.max_error_chars,
                    ),
                    test_cases_passed=passed,
                    total_test_cases=total,
                )

            if run_res.timed_out:
                return GradingOutcome(
                    status="TIME_LIMIT_EXCEEDED",
                    execution_time_ms=max_time_ms,
                    memory_usage_kb=max_mem_kb,
                    error_output=format_runtime_failure(
                        "TIME_LIMIT_EXCEEDED",
                        idx,
                        is_sample=case.is_sample,
                        stderr=run_res.stderr,
                        max_chars=cfg.max_error_chars,
                    ),
                    test_cases_passed=passed,
                    total_test_cases=total,
                )

            if run_res.exit_code != 0:
                return GradingOutcome(
                    status="RUNTIME_ERROR",
                    execution_time_ms=max_time_ms,
                    memory_usage_kb=max_mem_kb,
                    error_output=format_runtime_failure(
                        "RUNTIME_ERROR",
                        idx,
                        is_sample=case.is_sample,
                        stderr=run_res.stderr or run_res.stdout,
                        max_chars=cfg.max_error_chars,
                    ),
                    test_cases_passed=passed,
                    total_test_cases=total,
                )

            if normalize_output(run_res.stdout) != normalize_output(case.expected_output):
                return GradingOutcome(
                    status="WRONG_ANSWER",
                    execution_time_ms=max_time_ms,
                    memory_usage_kb=max_mem_kb,
                    error_output=format_wrong_answer_detail(
                        idx,
                        is_sample=case.is_sample,
                        actual_output=run_res.stdout,
                        expected_output=case.expected_output,
                        max_chars=cfg.max_error_chars,
                    ),
                    test_cases_passed=passed,
                    total_test_cases=total,
                )

            passed += 1

        return GradingOutcome(
            status="ACCEPTED",
            execution_time_ms=max_time_ms,
            memory_usage_kb=max_mem_kb,
            error_output="",
            test_cases_passed=passed,
            total_test_cases=total,
        )
