import shutil
import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from executor_config import ExecutorConfig
from grader import CaseSpec, grade_submission_code
from sandbox import NsjailSandboxRunner, SubprocessSandboxRunner

TWO_SUM_CASES = [
    CaseSpec(input="[2, 7, 11, 15]\n9\n", expected_output="0 1", is_sample=True),
    CaseSpec(input="[3, 2, 4]\n6\n", expected_output="1 2", is_sample=False),
]


def _cfg(**overrides) -> ExecutorConfig:
    base = ExecutorConfig(run_timeout_s=1.0, java_run_timeout_s=2.0)
    data = {**base.__dict__, **overrides}
    return ExecutorConfig(**data)


def test_python_accepted_and_wrong_answer_fail_fast():
    runner = SubprocessSandboxRunner()
    cfg = _cfg()

    ok_code = (
        "import json, sys\n"
        "nums = json.loads(sys.stdin.readline())\n"
        "target = int(sys.stdin.readline())\n"
        "seen = {}\n"
        "for i, x in enumerate(nums):\n"
        "    if target - x in seen:\n"
        "        print(seen[target - x], i)\n"
        "        break\n"
        "    seen[x] = i\n"
    )
    res = grade_submission_code(
        submission_id="sub-py-ok",
        language="python",
        code=ok_code,
        test_cases=TWO_SUM_CASES,
        runner=runner,
        cfg=cfg,
    )
    assert res.status == "ACCEPTED"
    assert res.test_cases_passed == 2
    assert res.total_test_cases == 2
    assert res.execution_time_ms is not None and res.execution_time_ms > 0
    assert res.memory_usage_kb is not None and res.memory_usage_kb > 0

    # Passes sample #1, fails hidden #2 -> error message must NOT leak hidden expected output
    partial_code = (
        "import sys\n"
        "_ = sys.stdin.read()\n"
        "print('0 1')\n"
    )
    wa = grade_submission_code(
        submission_id="sub-py-wa",
        language="python",
        code=partial_code,
        test_cases=TWO_SUM_CASES,
        runner=runner,
        cfg=cfg,
    )
    assert wa.status == "WRONG_ANSWER"
    assert wa.test_cases_passed == 1
    assert wa.error_output == "Wrong Answer on hidden test case #2."


def test_python_compilation_runtime_tle_and_stdout_cap():
    runner = SubprocessSandboxRunner()
    cfg = _cfg(run_timeout_s=0.3, max_output_bytes=4096)

    ce = grade_submission_code(
        submission_id="sub-ce",
        language="python",
        code="def broken(:\n    pass\n",
        test_cases=TWO_SUM_CASES,
        runner=runner,
        cfg=cfg,
    )
    assert ce.status == "COMPILATION_ERROR"
    assert ce.test_cases_passed == 0
    assert "SyntaxError" in ce.error_output

    re_res = grade_submission_code(
        submission_id="sub-re",
        language="python",
        code="print(1 / 0)\n",
        test_cases=TWO_SUM_CASES,
        runner=runner,
        cfg=cfg,
    )
    assert re_res.status == "RUNTIME_ERROR"
    assert "ZeroDivisionError" in re_res.error_output

    tle = grade_submission_code(
        submission_id="sub-tle",
        language="python",
        code="import time\ntime.sleep(2)\n",
        test_cases=TWO_SUM_CASES,
        runner=runner,
        cfg=cfg,
    )
    assert tle.status == "TIME_LIMIT_EXCEEDED"

    # Output flood gets truncated and killed instead of hanging or OOMing worker
    exec_flood = runner.run(
        (sys.executable, "-I", "-c", "while True: print('A' * 512)"),
        cwd=Path("."),
        timeout_s=2.0,
        max_output_bytes=2048,
    )
    assert exec_flood.output_truncated is True
    assert len(exec_flood.stdout.encode("utf-8")) <= 2048


@pytest.mark.skipif(shutil.which("g++") is None, reason="g++ not installed")
def test_cpp_accepted_and_compilation_error():
    runner = SubprocessSandboxRunner()
    cfg = _cfg()

    cpp_ok = (
        "#include <iostream>\n"
        "int main() {\n"
        "  int a, b;\n"
        "  if (std::cin >> a >> b) std::cout << (a + b) << '\\n';\n"
        "}\n"
    )
    res = grade_submission_code(
        submission_id="sub-cpp-ok",
        language="cpp",
        code=cpp_ok,
        test_cases=[CaseSpec(input="4 9\n", expected_output="13", is_sample=True)],
        runner=runner,
        cfg=cfg,
    )
    assert res.status == "ACCEPTED"
    assert res.test_cases_passed == 1

    ce = grade_submission_code(
        submission_id="sub-cpp-ce",
        language="cpp",
        code="int main() { missing_symbol(); }",
        test_cases=[CaseSpec(input="1 2\n", expected_output="3", is_sample=True)],
        runner=runner,
        cfg=cfg,
    )
    assert ce.status == "COMPILATION_ERROR"


@pytest.mark.skipif(
    shutil.which("javac") is None or shutil.which("java") is None,
    reason="JDK not installed",
)
def test_java_accepted():
    runner = SubprocessSandboxRunner()
    cfg = _cfg(java_run_timeout_s=4.0)

    java_ok = (
        "import java.util.*;\n"
        "public class Main {\n"
        "  public static void main(String[] args) {\n"
        "    Scanner sc = new Scanner(System.in);\n"
        "    System.out.println(sc.nextInt() + sc.nextInt());\n"
        "  }\n"
        "}\n"
    )
    res = grade_submission_code(
        submission_id="sub-java-ok",
        language="java",
        code=java_ok,
        test_cases=[CaseSpec(input="10 32\n", expected_output="42", is_sample=True)],
        runner=runner,
        cfg=cfg,
    )
    assert res.status == "ACCEPTED"
    assert res.test_cases_passed == 1


def test_nsjail_runner_constructs_isolated_command():
    jail = NsjailSandboxRunner(nsjail_path="/usr/bin/nsjail")
    mock_inner = MagicMock()
    jail._fallback = mock_inner

    jail.run(
        ("/usr/bin/python3", "-I", "solution.py"),
        cwd=Path("/tmp/work"),
        stdin_data="1 2\n",
        timeout_s=2.0,
        memory_limit_mb=256,
        max_pids=1,
        use_memory_rlimit=True,
    )

    called_cmd = mock_inner.run.call_args.args[0]
    assert called_cmd[0] == "/usr/bin/nsjail"
    assert "--cgroup_mem_max" in called_cmd
    assert "--cgroup_pids_max" in called_cmd
    assert "--rlimit_as" in called_cmd
    assert called_cmd[-3:] == ("/usr/bin/python3", "-I", "solution.py")
