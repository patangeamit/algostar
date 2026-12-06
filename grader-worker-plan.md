# AlgoStar Grader Worker Design Plan

## 1. Purpose & Scope

AlgoStar's backend API (`POST /api/submissions/`) persists each `Submission` in PostgreSQL (`PENDING` -> `QUEUED`) and publishes an event to Kafka topic `algostar.submissions.v1` (`{submission_id, problem_id, language, code}`). Currently, no service consumes those events.

The **Grader Worker** is a standalone service (under e.g. `worker/` or `grader/`) that consumes submission events from Kafka, executes untrusted user code safely against all `TestCase` rows for the target `Problem`, persists execution metrics and verdicts on `Submission`, and triggers problem retention via `record_problem_solved`.

---

## 2. High-Level Architecture

```mermaid
flowchart LR
    API["Django API"] -->|"(1) Save QUEUED"| PG[("PostgreSQL")]
    API -->|"(2) Produce event"| Kafka["Kafka: algostar.submissions.v1"]
    Kafka -->|"(3) Consume (consumer group)"| Worker["Grader Worker"]
    Worker -->|"(4) Mark RUNNING & fetch TestCases"| PG
    Worker -->|"(5) Run in isolated sandbox"| Sandbox["Isolated Sandbox (nsjail / Docker)"]
    Sandbox -->|"(6) stdout, stderr, exit code, time, mem"| Worker
    Worker -->|"(7) Save verdict + record_problem_solved"| PG
    Worker -.->|"(8) Poison / fatal failure"| DLQ["Kafka DLQ: algostar.submissions.dlq.v1"]
```

### Key Architectural Choice: Direct DB Persistence vs. Result Kafka Topic
- **Phase 1 (Recommended for simplicity)**: The worker reads test cases from PostgreSQL (or via an internal API) and writes the `RUNNING` / terminal `Submission` status + calls `record_problem_solved(submission)` in a single atomic transaction.
- **Phase 2 (If decoupling worker from DB credentials)**: Worker only receives test cases via an internal backend endpoint (or Kafka payload) and publishes results to `algostar.submission_results.v1`, which a backend consumer persists. Phase 1 is much simpler to operate initially while keeping the door open for Phase 2.

---

## 3. Kafka Consumer & Delivery Semantics

1. **Consumer Group**: `algostar-grader-workers` subscribed to `KAFKA_SUBMISSIONS_TOPIC` (`algostar.submissions.v1`), keyed by `submission_id`.
2. **Manual Offset Commits (`enable.auto.commit = False`)**:
   - Commit the Kafka offset **only after** the terminal verdict (`ACCEPTED`, `WRONG_ANSWER`, etc.) or DLQ handoff is durably saved.
   - Prevents losing queued submissions if a worker crashes mid-execution.
3. **Idempotency & Concurrency Guard**:
   - Before executing, perform an atomic conditional update on `Submission`:
     ```sql
     UPDATE submissions_submission
     SET status = 'RUNNING', updated_at = NOW()
     WHERE id = :submission_id AND status IN ('PENDING', 'QUEUED')
     ```
   - If 0 rows are updated (already `RUNNING`, `ACCEPTED`, `CANCELLED`, etc.), skip execution and commit the offset.
   - Use `max.poll.interval.ms` comfortably above worst-case compile + all-testcase timeout (e.g., `120_000 ms`) or call `consumer.pause()` / `poll(0)` heartbeats on a background thread during long executions so the consumer isn't evicted from the group.
4. **Dead-Letter Queue (`algostar.submissions.dlq.v1`)**:
   - After e.g. 3 transient retries (DB/network hiccups), mark `Submission.status = INTERNAL_ERROR` and publish the raw event + error trace to the DLQ instead of blocking the partition.

---

## 4. Security & Sandboxing (Untrusted Code Execution)

Running arbitrary Python, C++, and Java code requires **strict isolation**—never execute directly via `subprocess.run` on the worker host.

| Layer | Control |
| :--- | :--- |
| **Container / Syscall Isolation** | **Recommended**: `nsjail` or `isolate` inside the worker container (or ephemeral rootless Docker/Firecracker microVMs). Disable `clone`/`fork` beyond allowed thread caps (Java JVM needs threads; Python/C++ can cap `RLIMIT_NPROC`). |
| **Network** | Completely disabled (`--disable_clone_newnet` / `--network=none`). Zero outbound or localhost access (no access to PostgreSQL, Kafka, or metadata IPs). |
| **Filesystem** | Read-only rootfs + language runtime libraries; tiny ephemeral `tmpfs` `/workspace` per submission (e.g., `64 MB` max, `noexec` on scratch if possible, cleaned immediately in `finally`). |
| **Resource Limits (cgroups / rlimits)** | Wall-clock timeout (e.g. `2s` per test case for C++/Python, `3s` for Java; `10s` compile timeout), CPU time limit, memory limit (e.g. `256 MB` / `512 MB`), max output cap (`stdout`/`stderr` truncated at `64 KB` to prevent disk/DB flooding), max file size (`16 MB`). |
| **Non-root Execution** | Always execute user code under an unprivileged UID/GID (`nobody` or ephemeral UID). |

---

## 5. Language Compilation & Execution Pipeline

Support the three languages defined in `common.enums.ProgrammingLanguage`:

| Language | File | Compile Step (Isolated) | Run Step (Per Test Case) |
| :--- | :--- | :--- | :--- |
| `python` | `solution.py` | Optional syntax check (`python3 -m py_compile solution.py`) -> `COMPILATION_ERROR` on failure | `python3 -I solution.py` (`-I` isolated mode) |
| `cpp` | `solution.cpp` | `g++ -std=c++20 -O2 -pipe solution.cpp -o solution` (cap compile output & time) | `./solution` |
| `java` | `Main.java` | `javac -encoding UTF-8 Main.java` | `java -Xmx256m -XX:+ExitOnOutOfMemoryError Main` |

### Execution Flow Per Submission
1. **Fetch Problem & TestCases**: Load `Problem` and `TestCase.objects.filter(problem_id=...).order_by("id")`.
   - If `total_test_cases == 0`, fail fast with `INTERNAL_ERROR` (`"Problem has no test cases configured."`).
2. **Prepare Temp Workspace & Compile** (for compiled languages):
   - On non-zero compile exit code or compile timeout -> set `status = COMPILATION_ERROR`, store truncated compiler `stderr` in `error_output`, `test_cases_passed = 0`, and finish.
3. **Run Test Cases Sequentially (Fail-Fast)**:
   - Feed `test_case.input` via `stdin`.
   - Capture `stdout`, `stderr`, exit code, wall/CPU `execution_time_ms`, and peak RSS `memory_usage_kb`.
   - Map outcomes to `common.enums.SubmissionStatus`:
     - Timeout -> `TIME_LIMIT_EXCEEDED`
     - Memory exceeded / OOM kill -> `MEMORY_LIMIT_EXCEEDED`
     - Non-zero exit code -> `RUNTIME_ERROR` (save truncated `stderr`)
     - Output mismatch -> `WRONG_ANSWER`
     - Match -> increment `test_cases_passed`, track `max(execution_time_ms)` and `max(memory_usage_kb)`, continue.
   - Stop on first failing test case (standard LeetCode semantics) to save compute.
4. **Output Comparison**:
   - Normalize trailing whitespace per line and trailing newlines (`"\n".join(line.rstrip() for line in s.strip().splitlines())`), with optional problem-level comparator mode later (exact vs token vs float epsilon for problems like *Median of Two Sorted Arrays*).

---

## 6. Database Update & Retention Integration

Inside `transaction.atomic()` when grading completes:
1. Update `Submission`:
   - `status` (terminal `SubmissionStatus`)
   - `execution_time_ms` (max across executed cases)
   - `memory_usage_kb` (max across executed cases)
   - `error_output` (truncated compiler/runtime error or mismatch hint for sample cases; do **not** leak hidden test case inputs/outputs in `error_output`!)
   - `test_cases_passed`, `total_test_cases`
2. If `status == SubmissionStatus.ACCEPTED`:
   - Call `record_problem_solved(submission)` from `apps.problems.retention`, which atomically updates `UserProblemProgress` (`last_solved_at`, `expires_at = solved_at + 20d/12d/7d`, `solve_count`, `last_submission`).

---

## 7. Operational Concerns & Scaling

- **Stuck `RUNNING` Reaper**: Periodic sweep (or startup check) transitioning submissions stuck in `RUNNING` for `> 2 minutes` to `INTERNAL_ERROR` (or re-queuing once) in case a worker OOMs or receives `SIGKILL`.
- **Per-Problem Limits**: Future migration on `Problem` to add `time_limit_ms` (default `2000`) and `memory_limit_mb` (default `256`) rather than hardcoding globally.
- **Horizontal Scaling**: Increase Kafka topic partitions on `algostar.submissions.v1` (e.g., `6` or `12` partitions) and run multiple worker replicas in the same consumer group; each worker runs 1 sandboxed execution per core/slot so CPU/memory contention doesn't skew `execution_time_ms`.
- **Observability**: Structured JSON logs (`submission_id`, `problem_id`, `language`, `verdict`, `duration_ms`), Prometheus metrics (queue lag, verdict counts, sandbox latency), and a liveness check verifying Kafka consumer heartbeat + DB connectivity.
