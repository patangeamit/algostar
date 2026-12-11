def normalize_output(text: str) -> str:
    """Normalize line endings and strip trailing whitespace per line and overall."""
    cleaned = text.replace("\r\n", "\n").strip()
    if not cleaned:
        return ""
    return "\n".join(line.rstrip() for line in cleaned.splitlines())


def truncate_text(text: str, max_chars: int = 4096) -> str:
    if len(text) <= max_chars:
        return text
    suffix = "\n... [output truncated]"
    keep = max(0, max_chars - len(suffix))
    return text[:keep] + suffix


def format_wrong_answer_detail(
    case_index: int,
    *,
    is_sample: bool,
    actual_output: str,
    expected_output: str,
    max_chars: int = 4096,
) -> str:
    if not is_sample:
        return f"Wrong Answer on hidden test case #{case_index}."
    detail = (
        f"Wrong Answer on sample test case #{case_index}.\n"
        f"Expected:\n{normalize_output(expected_output)}\n\n"
        f"Got:\n{normalize_output(actual_output)}"
    )
    return truncate_text(detail, max_chars=max_chars)


def format_runtime_failure(
    verdict: str,
    case_index: int,
    *,
    is_sample: bool,
    stderr: str,
    max_chars: int = 4096,
) -> str:
    label = {
        "RUNTIME_ERROR": "Runtime Error",
        "TIME_LIMIT_EXCEEDED": "Time Limit Exceeded",
        "MEMORY_LIMIT_EXCEEDED": "Memory Limit Exceeded",
    }.get(verdict, verdict)

    visibility = "sample" if is_sample else "hidden"
    header = f"{label} on {visibility} test case #{case_index}."
    cleaned_stderr = stderr.strip()
    if is_sample and cleaned_stderr:
        return truncate_text(f"{header}\n{cleaned_stderr}", max_chars=max_chars)
    return header
