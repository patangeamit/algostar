from comparator import (
    format_runtime_failure,
    format_wrong_answer_detail,
    normalize_output,
)


def test_normalize_output_strips_line_endings_and_trailing_spaces():
    assert normalize_output("0 1  \r\n2 3 \r\n\r\n") == "0 1\n2 3"
    assert normalize_output("   \n\t ") == ""


def test_wrong_answer_redacts_hidden_test_cases():
    sample = format_wrong_answer_detail(
        1,
        is_sample=True,
        actual_output="0 2",
        expected_output="0 1",
    )
    assert "Expected:\n0 1" in sample
    assert "Got:\n0 2" in sample

    hidden = format_wrong_answer_detail(
        3,
        is_sample=False,
        actual_output="secret_out",
        expected_output="expected_secret",
    )
    assert hidden == "Wrong Answer on hidden test case #3."
    assert "expected_secret" not in hidden
    assert "secret_out" not in hidden


def test_runtime_failure_redacts_hidden_stderr():
    sample = format_runtime_failure(
        "RUNTIME_ERROR",
        1,
        is_sample=True,
        stderr="ZeroDivisionError: division by zero",
    )
    assert "ZeroDivisionError" in sample

    hidden = format_runtime_failure(
        "RUNTIME_ERROR",
        4,
        is_sample=False,
        stderr="secret input leaked in traceback",
    )
    assert hidden == "Runtime Error on hidden test case #4."
