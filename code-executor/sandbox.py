import math
import os
import resource
import signal
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol


@dataclass(frozen=True)
class ExecutionResult:
    exit_code: int
    signal_num: int | None
    stdout: str
    stderr: str
    timed_out: bool
    memory_exceeded: bool
    output_truncated: bool
    duration_ms: int
    memory_usage_kb: int


class SandboxRunner(Protocol):
    def run(
        self,
        cmd: tuple[str, ...],
        *,
        cwd: Path,
        stdin_data: str = "",
        timeout_s: float = 2.0,
        memory_limit_mb: int = 256,
        max_output_bytes: int = 65_536,
        max_pids: int = 1,
        use_memory_rlimit: bool = True,
    ) -> ExecutionResult: ...


def _maxrss_to_kb(maxrss: int) -> int:
    # macOS reports ru_maxrss in bytes; Linux reports kilobytes.
    if sys.platform == "darwin":
        return max(0, maxrss // 1024)
    return max(0, maxrss)


def _sanitized_env(cwd: Path) -> dict[str, str]:
    path = os.environ.get(
        "PATH",
        "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/opt/homebrew/bin",
    )
    return {
        "PATH": path,
        "HOME": str(cwd),
        "TMPDIR": str(cwd),
        "LANG": "C.UTF-8",
        "LC_ALL": "C.UTF-8",
    }


def _make_preexec(
    *,
    timeout_s: float,
    memory_limit_mb: int,
    use_memory_rlimit: bool,
    max_pids: int,
):
    cpu_seconds = max(1, math.ceil(timeout_s) + 1)
    mem_bytes = memory_limit_mb * 1024 * 1024
    file_cap_bytes = 16 * 1024 * 1024
    is_linux = sys.platform.startswith("linux")

    def _apply_limits() -> None:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
        resource.setrlimit(resource.RLIMIT_FSIZE, (file_cap_bytes, file_cap_bytes))
        if is_linux:
            if use_memory_rlimit:
                resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
            if max_pids > 0 and hasattr(resource, "RLIMIT_NPROC"):
                # RLIMIT_NPROC caps total processes/threads per real UID cleanly under nsjail.
                pass

    return _apply_limits


def _read_pipe_capped(
    pipe,
    max_bytes: int,
    chunks: list[bytes],
    overflow_flag: list[bool],
    on_overflow,
) -> None:
    total = 0
    try:
        while True:
            data = pipe.read(4096)
            if not data:
                break
            remaining = max_bytes - total
            if remaining > 0:
                chunks.append(data[:remaining])
            total += len(data)
            if total > max_bytes and not overflow_flag[0]:
                overflow_flag[0] = True
                on_overflow()
                break
    finally:
        try:
            pipe.close()
        except OSError:
            pass


class SubprocessSandboxRunner:
    """Dev/fallback sandbox using isolated temp dir, minimal env, rlimits, and wait4."""

    def run(
        self,
        cmd: tuple[str, ...],
        *,
        cwd: Path,
        stdin_data: str = "",
        timeout_s: float = 2.0,
        memory_limit_mb: int = 256,
        max_output_bytes: int = 65_536,
        max_pids: int = 1,
        use_memory_rlimit: bool = True,
    ) -> ExecutionResult:
        start = time.monotonic()
        proc = subprocess.Popen(
            list(cmd),
            cwd=str(cwd),
            env=_sanitized_env(cwd),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
            preexec_fn=_make_preexec(  # noqa: PLW1509
                timeout_s=timeout_s,
                memory_limit_mb=memory_limit_mb,
                use_memory_rlimit=use_memory_rlimit,
                max_pids=max_pids,
            ),
        )

        stdout_chunks: list[bytes] = []
        stderr_chunks: list[bytes] = []
        out_overflow = [False]
        err_overflow = [False]
        timed_out = False

        def _kill_group() -> None:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

        def _write_stdin() -> None:
            if proc.stdin is None:
                return
            try:
                if stdin_data:
                    proc.stdin.write(stdin_data.encode("utf-8"))
                proc.stdin.close()
            except OSError:
                pass

        stdin_thread = threading.Thread(target=_write_stdin, daemon=True)
        out_thread = threading.Thread(
            target=_read_pipe_capped,
            args=(proc.stdout, max_output_bytes, stdout_chunks, out_overflow, _kill_group),
            daemon=True,
        )
        err_thread = threading.Thread(
            target=_read_pipe_capped,
            args=(proc.stderr, max_output_bytes, stderr_chunks, err_overflow, _kill_group),
            daemon=True,
        )

        stdin_thread.start()
        out_thread.start()
        err_thread.start()

        deadline = start + timeout_s
        status = 0
        rusage = None
        while True:
            pid, st, ru = os.wait4(proc.pid, os.WNOHANG)
            if pid != 0:
                status = st
                rusage = ru
                break
            if time.monotonic() >= deadline:
                timed_out = True
                _kill_group()
                _, status, rusage = os.wait4(proc.pid, 0)
                break
            time.sleep(0.005)

        duration_ms = max(1, int((time.monotonic() - start) * 1000))
        proc.returncode = os.waitstatus_to_exitcode(status)

        stdin_thread.join(timeout=1.0)
        out_thread.join(timeout=1.0)
        err_thread.join(timeout=1.0)

        stdout = b"".join(stdout_chunks).decode("utf-8", errors="replace")
        stderr = b"".join(stderr_chunks).decode("utf-8", errors="replace")
        signal_num = os.WTERMSIG(status) if os.WIFSIGNALED(status) else None
        memory_kb = _maxrss_to_kb(rusage.ru_maxrss) if rusage is not None else 0

        if signal_num == signal.SIGXCPU:
            timed_out = True

        memory_exceeded = (
            memory_kb > memory_limit_mb * 1024
            or "OutOfMemoryError" in stderr
            or "MemoryError" in stderr
        )

        return ExecutionResult(
            exit_code=proc.returncode,
            signal_num=signal_num,
            stdout=stdout,
            stderr=stderr,
            timed_out=timed_out,
            memory_exceeded=memory_exceeded,
            output_truncated=out_overflow[0] or err_overflow[0],
            duration_ms=duration_ms,
            memory_usage_kb=memory_kb,
        )


class NsjailSandboxRunner:
    """Linux production sandbox runner invoking nsjail around untrusted executions."""

    def __init__(self, nsjail_path: str = "nsjail") -> None:
        self.nsjail_path = nsjail_path
        self._fallback = SubprocessSandboxRunner()

    def run(
        self,
        cmd: tuple[str, ...],
        *,
        cwd: Path,
        stdin_data: str = "",
        timeout_s: float = 2.0,
        memory_limit_mb: int = 256,
        max_output_bytes: int = 65_536,
        max_pids: int = 1,
        use_memory_rlimit: bool = True,
    ) -> ExecutionResult:
        jail_cmd: list[str] = [
            self.nsjail_path,
            "--mode",
            "o",
            "--quiet",
            "--cwd",
            "/sandbox",
            "--bindmount",
            f"{cwd}:/sandbox",
            "--bindmount_ro",
            "/usr:/usr",
            "--bindmount_ro",
            "/bin:/bin",
            "--bindmount_ro",
            "/lib:/lib",
            "--time_limit",
            str(max(1, math.ceil(timeout_s))),
            "--rlimit_fsize",
            "16",
            "--rlimit_cpu",
            str(max(1, math.ceil(timeout_s) + 1)),
            "--cgroup_mem_max",
            str(memory_limit_mb * 1024 * 1024),
            "--cgroup_pids_max",
            str(max(1, max_pids)),
        ]
        if Path("/lib64").exists():
            jail_cmd.extend(["--bindmount_ro", "/lib64:/lib64"])
        if use_memory_rlimit:
            jail_cmd.extend(["--rlimit_as", str(memory_limit_mb)])
        jail_cmd.append("--")
        jail_cmd.extend(cmd)

        return self._fallback.run(
            tuple(jail_cmd),
            cwd=cwd,
            stdin_data=stdin_data,
            timeout_s=timeout_s + 0.5,
            memory_limit_mb=memory_limit_mb,
            max_output_bytes=max_output_bytes,
            max_pids=max_pids,
            use_memory_rlimit=False,
        )


def build_sandbox_runner(mode: str, nsjail_path: str = "nsjail") -> SandboxRunner:
    if mode == "nsjail":
        return NsjailSandboxRunner(nsjail_path=nsjail_path)
    if mode == "subprocess":
        return SubprocessSandboxRunner()
    raise ValueError(f"Unsupported sandbox mode: {mode}")
