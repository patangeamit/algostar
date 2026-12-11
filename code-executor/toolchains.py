import sys
from dataclasses import dataclass

from executor_config import ExecutorConfig


@dataclass(frozen=True)
class Toolchain:
    language: str
    source_filename: str
    compile_cmd: tuple[str, ...] | None
    run_cmd: tuple[str, ...]
    run_timeout_s: float
    use_memory_rlimit: bool = True
    max_pids: int = 1


def get_toolchain(language: str, cfg: ExecutorConfig) -> Toolchain:
    """Return compile and run settings for a supported submission language."""
    normalized = language.strip().lower()

    if normalized == "python":
        return Toolchain(
            language="python",
            source_filename="solution.py",
            compile_cmd=(sys.executable, "-m", "py_compile", "solution.py"),
            run_cmd=(sys.executable, "-I", "solution.py"),
            run_timeout_s=cfg.run_timeout_s,
            use_memory_rlimit=True,
            max_pids=1,
        )

    if normalized == "cpp":
        return Toolchain(
            language="cpp",
            source_filename="solution.cpp",
            compile_cmd=(
                "g++",
                "-std=c++20",
                "-O2",
                "-pipe",
                "solution.cpp",
                "-o",
                "solution",
            ),
            run_cmd=("./solution",),
            run_timeout_s=cfg.run_timeout_s,
            use_memory_rlimit=True,
            max_pids=1,
        )

    if normalized == "java":
        return Toolchain(
            language="java",
            source_filename="Main.java",
            compile_cmd=("javac", "-encoding", "UTF-8", "Main.java"),
            run_cmd=(
                "java",
                "-Xms16m",
                f"-Xmx{cfg.memory_limit_mb}m",
                "-XX:+ExitOnOutOfMemoryError",
                "Main",
            ),
            run_timeout_s=cfg.java_run_timeout_s,
            # JVM virtual reservations exceed small RLIMIT_AS; heap + cgroup cap physical memory.
            use_memory_rlimit=False,
            max_pids=32,
        )

    raise ValueError(f"Unsupported language: {language}")
