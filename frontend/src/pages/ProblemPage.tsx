import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import CodeMirror from "@uiw/react-codemirror";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  FileText,
  History,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Terminal,
} from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { DifficultyBadge } from "../components/DifficultyBadge";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { RetentionBadge } from "../components/RetentionBadge";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import type {
  Problem,
  ProgrammingLanguage,
  SubmissionDetail,
} from "../types/api";
import {
  getDraftStorageKey,
  getLanguageOption,
  getStarterCode,
  LANGUAGE_OPTIONS,
  TERMINAL_SUBMISSION_STATUSES,
} from "../utils/languages";

type LeftTab = "description" | "guide" | "submissions";
type ConsoleTab = "testcase" | "result";

function getLanguageExtension(language: ProgrammingLanguage) {
  switch (language) {
    case "python":
      return [python()];
    case "java":
      return [java()];
    case "cpp":
      return [cpp()];
  }
}

function loadDraftCode(
  slug: string,
  language: ProgrammingLanguage,
  problem?: Problem | null,
): string {
  const saved = localStorage.getItem(getDraftStorageKey(slug, language));
  return saved ?? getStarterCode(language, problem);
}

export function ProblemPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { isAuthenticated } = useAuth();
  const { theme } = useTheme();
  const location = useLocation();

  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [leftTab, setLeftTab] = useState<LeftTab>("description");
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>("testcase");
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [activeCaseIndex, setActiveCaseIndex] = useState(0);

  const [language, setLanguage] = useState<ProgrammingLanguage>("python");
  const [code, setCode] = useState<string>(() => loadDraftCode(slug, "python"));

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeSubmission, setActiveSubmission] = useState<SubmissionDetail | null>(null);
  const [polling, setPolling] = useState(false);

  const [submissions, setSubmissions] = useState<SubmissionDetail[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [submissionsError, setSubmissionsError] = useState<string | null>(null);
  const [expandedSubmissionIds, setExpandedSubmissionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [submissionDetails, setSubmissionDetails] = useState<
    Record<string, SubmissionDetail>
  >({});
  const [loadingDetailIds, setLoadingDetailIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Horizontal split pane sizing
  const [leftWidthPct, setLeftWidthPct] = useState(46);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const problemCacheRef = useRef<Map<string, Problem>>(new Map());

  // Load problem
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setActiveCaseIndex(0);
    setLeftTab("description");
    setActiveSubmission(null);
    setSubmitError(null);
    setExpandedSubmissionIds(new Set());
    setSubmissionDetails({});
    setDetailErrors({});

    const cached = problemCacheRef.current.get(slug);
    if (cached) {
      setProblem(cached);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setProblem((current) => {
      if (current) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      return current;
    });

    api
      .getProblem(slug)
      .then((data) => {
        if (!cancelled) {
          problemCacheRef.current.set(slug, data);
          setProblem(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof ApiError ? err.message : "Failed to load problem.",
          );
          setProblem(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Sync draft code when slug, language, or loaded problem starter_code changes
  useEffect(() => {
    if (!slug) return;
    const loadedProblem = problem && problem.slug === slug ? problem : null;
    setCode(loadDraftCode(slug, language, loadedProblem));
  }, [slug, language, problem]);

  const handleCodeChange = useCallback(
    (value: string) => {
      setCode(value);
      if (slug) {
        localStorage.setItem(getDraftStorageKey(slug, language), value);
      }
    },
    [slug, language],
  );

  const handleResetCode = () => {
    const loadedProblem = problem && problem.slug === slug ? problem : null;
    const starter = getStarterCode(language, loadedProblem);
    setCode(starter);
    if (slug) {
      localStorage.removeItem(getDraftStorageKey(slug, language));
    }
  };

  const fetchProblemSubmissions = useCallback(async () => {
    if (!problem || !isAuthenticated) return;
    setSubmissionsLoading(true);
    setSubmissionsError(null);
    try {
      const res = await api.listSubmissions({
        problem_id: problem.id,
        page_size: 20,
      });
      setSubmissions(res.results);
    } catch (err) {
      setSubmissionsError(
        err instanceof ApiError ? err.message : "Could not load submissions.",
      );
    } finally {
      setSubmissionsLoading(false);
    }
  }, [problem, isAuthenticated]);

  useEffect(() => {
    if (leftTab === "submissions" && isAuthenticated && problem) {
      void fetchProblemSubmissions();
    }
  }, [leftTab, isAuthenticated, problem, fetchProblemSubmissions]);

  // Poll active submission until terminal state (max 15 attempts)
  useEffect(() => {
    if (
      !activeSubmission ||
      TERMINAL_SUBMISSION_STATUSES.has(activeSubmission.status)
    ) {
      setPolling(false);
      return;
    }

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 15;
    setPolling(true);

    const timer = window.setInterval(async () => {
      attempts += 1;
      try {
        const latest = await api.getSubmission(activeSubmission.id);
        if (cancelled) return;
        setActiveSubmission(latest);
        if (TERMINAL_SUBMISSION_STATUSES.has(latest.status)) {
          setPolling(false);
          window.clearInterval(timer);
          void fetchProblemSubmissions();
          if (latest.status === "ACCEPTED") {
            void api.getProblem(slug).then(setProblem).catch(() => {});
          }
        } else if (attempts >= maxAttempts) {
          setPolling(false);
          window.clearInterval(timer);
        }
      } catch {
        if (!cancelled) {
          setPolling(false);
          window.clearInterval(timer);
        }
      }
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeSubmission?.id, activeSubmission?.status, fetchProblemSubmissions]);

  const handleSubmit = async () => {
    if (!problem || !isAuthenticated) return;
    if (!code.trim()) {
      setConsoleOpen(true);
      setConsoleTab("result");
      setSubmitError("Code cannot be empty.");
      return;
    }
    if (code.length > 100_000) {
      setConsoleOpen(true);
      setConsoleTab("result");
      setSubmitError("Code exceeds the maximum length of 100,000 characters.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setConsoleOpen(true);
    setConsoleTab("result");

    try {
      const submission = await api.createSubmission({
        problem_id: problem.id,
        language,
        code,
      });
      setActiveSubmission(submission);
      void fetchProblemSubmissions();
    } catch (err) {
      if (err instanceof ApiError) {
        const extra =
          err.status === 503 &&
          err.data &&
          typeof err.data === "object" &&
          "submission_id" in err.data
            ? ` (Submission ID: ${String((err.data as { submission_id: string }).submission_id)})`
            : "";
        setSubmitError(`${err.message}${extra}`);
      } else {
        setSubmitError("Failed to submit code. Check backend connectivity.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshActive = async () => {
    if (!activeSubmission) return;
    try {
      const latest = await api.getSubmission(activeSubmission.id);
      setActiveSubmission(latest);
      void fetchProblemSubmissions();
      if (latest.status === "ACCEPTED") {
        void api.getProblem(slug).then(setProblem).catch(() => {});
      }
    } catch {
      // Ignore transient refresh failure
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleToggleSubmissionExpand = async (sub: SubmissionDetail) => {
    const isAlreadyExpanded = expandedSubmissionIds.has(sub.id);
    setExpandedSubmissionIds((prev) => {
      const next = new Set(prev);
      if (isAlreadyExpanded) {
        next.delete(sub.id);
      } else {
        next.add(sub.id);
      }
      return next;
    });

    if (isAlreadyExpanded) {
      return;
    }

    const cached = submissionDetails[sub.id];
    if (cached?.code !== undefined || sub.code !== undefined) {
      return;
    }

    setLoadingDetailIds((prev) => new Set(prev).add(sub.id));
    setDetailErrors((prev) => {
      const next = { ...prev };
      delete next[sub.id];
      return next;
    });

    try {
      const detail = await api.getSubmission(sub.id);
      setSubmissionDetails((prev) => ({ ...prev, [sub.id]: detail }));
    } catch (err) {
      setDetailErrors((prev) => ({
        ...prev,
        [sub.id]:
          err instanceof ApiError ? err.message : "Failed to load submission code.",
      }));
    } finally {
      setLoadingDetailIds((prev) => {
        const next = new Set(prev);
        next.delete(sub.id);
        return next;
      });
    }
  };

  // Drag resizer logic
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.min(68, Math.max(28, pct)));
    };

    const onMouseUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = "";
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  const startDrag = (e: ReactMouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    document.body.style.cursor = "col-resize";
  };

  const editorExtensions = useMemo(
    () => getLanguageExtension(language),
    [language],
  );

  if (loading && !problem) {
    return (
      <div className="empty-state" style={{ flex: 1, justifyContent: "center" }}>
        <Loader2 size={26} className="spin" />
        <span>Loading problem...</span>
      </div>
    );
  }

  if (loadError || !problem) {
    return (
      <main className="home-container">
        <div className="alert alert--danger">
          <AlertCircle size={16} />
          <span>{loadError || "Problem not found."}</span>
        </div>
        <div>
          <Link to="/" className="btn btn--secondary btn--sm">
            <ArrowLeft size={14} />
            Back to Problems
          </Link>
        </div>
      </main>
    );
  }

  const sampleCases = problem.sample_test_cases;
  const activeCase = sampleCases[activeCaseIndex] ?? null;

  return (
    <div className="workspace" ref={workspaceRef}>
      {/* LEFT PANE: Description & Submission History */}
      <section className="pane" style={{ width: `${leftWidthPct}%` }}>
        <div className="pane-tabs">
          <div className="pane-tabs__list">
            <button
              type="button"
              className={`pane-tab ${leftTab === "description" ? "pane-tab--active" : ""}`}
              onClick={() => setLeftTab("description")}
            >
              <FileText size={14} />
              Description
            </button>
            <button
              type="button"
              className={`pane-tab ${leftTab === "guide" ? "pane-tab--active" : ""}`}
              onClick={() => setLeftTab("guide")}
            >
              <BookOpen size={14} />
              Guide
            </button>
            <button
              type="button"
              className={`pane-tab ${leftTab === "submissions" ? "pane-tab--active" : ""}`}
              onClick={() => setLeftTab("submissions")}
            >
              <History size={14} />
              Submissions
            </button>
          </div>

          <Link to="/" className="btn btn--ghost btn--sm">
            <ArrowLeft size={13} />
            Problems
          </Link>
        </div>

        <div className={`pane-body ${refreshing ? "is-refreshing" : ""}`}>
          {leftTab === "description" ? (
            <>
              <div className="problem-header">
                <h1 className="problem-header__title">
                  {problem.id}. {problem.title}
                </h1>
                <div className="problem-meta">
                  <DifficultyBadge difficulty={problem.difficulty} />
                  <RetentionBadge retention={problem.retention} />
                  {problem.tags.map((tag) => (
                    <span key={tag} className="tag-chip" style={{ cursor: "default" }}>
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="problem-description">{problem.description}</div>

              {sampleCases.length > 0 && (
                <div style={{ marginBottom: 22 }}>
                  <h2 className="section-heading">Examples</h2>
                  {sampleCases.map((tc, index) => (
                    <div key={tc.id} className="example-card">
                      <div className="example-card__header">
                        <span>Example {index + 1}</span>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          style={{ padding: "2px 6px", fontSize: 11.5 }}
                          onClick={() => void handleCopy(tc.input, `tc-${tc.id}`)}
                        >
                          {copiedKey === `tc-${tc.id}` ? (
                            <>
                              <Check size={12} color="var(--success)" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy size={12} />
                              Copy input
                            </>
                          )}
                        </button>
                      </div>
                      <div className="example-card__line">
                        <span className="example-card__key">Input:</span>
                        <span className="example-card__val">{tc.input}</span>
                      </div>
                      <div className="example-card__line">
                        <span className="example-card__key">Output:</span>
                        <span className="example-card__val">{tc.expected_output}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {problem.constraints && (
                <div>
                  <h2 className="section-heading">Constraints</h2>
                  <div className="constraints-box">{problem.constraints}</div>
                </div>
              )}
            </>
          ) : leftTab === "guide" ? (
            problem.guide && problem.guide.trim() ? (
              <MarkdownRenderer content={problem.guide} />
            ) : (
              <div className="empty-state">
                <BookOpen size={24} />
                <span>No guide has been written for this problem yet.</span>
              </div>
            )
          ) : !isAuthenticated ? (
            <div className="empty-state">
              <span>Sign in to view your submissions for this problem.</span>
              <Link
                to="/login"
                state={{ from: location.pathname }}
                className="btn btn--primary btn--sm"
              >
                Sign In
              </Link>
            </div>
          ) : submissionsLoading ? (
            <div className="empty-state">
              <Loader2 size={22} className="spin" />
              <span>Loading submissions...</span>
            </div>
          ) : submissionsError ? (
            <div className="alert alert--danger">
              <AlertCircle size={16} />
              <span>{submissionsError}</span>
            </div>
          ) : submissions.length === 0 ? (
            <div className="empty-state">
              <span>No submissions yet for {problem.title}.</span>
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <span style={{ color: "var(--text-secondary)", fontSize: 12.5 }}>
                  Showing your latest {submissions.length} submission(s)
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void fetchProblemSubmissions()}
                >
                  <RefreshCw size={13} />
                  Refresh
                </button>
              </div>
              {submissions.map((sub) => {
                const isExpanded = expandedSubmissionIds.has(sub.id);
                const detail = submissionDetails[sub.id];
                const resolvedCode = detail?.code ?? sub.code;
                const isLoadingDetail = loadingDetailIds.has(sub.id);
                const detailError = detailErrors[sub.id];

                return (
                  <div key={sub.id} className="submission-row">
                    <div className="submission-row__top">
                      <StatusBadge status={sub.status} />
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          style={{
                            fontSize: 12,
                            color: "var(--text-muted)",
                            fontFamily: "var(--font-mono)",
                          }}
                        >
                          {sub.language}
                        </span>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          style={{ padding: "3px 6px" }}
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? "Collapse submission code"
                              : "Expand submission code"
                          }
                          title={isExpanded ? "Hide code" : "View submitted code"}
                          onClick={() => void handleToggleSubmissionExpand(sub)}
                        >
                          {isExpanded ? (
                            <ChevronDown size={15} />
                          ) : (
                            <ChevronRight size={15} />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="submission-row__meta">
                      <span>
                        Cases: {sub.test_cases_passed}/{sub.total_test_cases}
                      </span>
                      {sub.execution_time_ms !== null && (
                        <span>Runtime: {sub.execution_time_ms} ms</span>
                      )}
                      {sub.memory_usage_kb !== null && (
                        <span>Memory: {sub.memory_usage_kb} KB</span>
                      )}
                      <span>{new Date(sub.created_at).toLocaleString()}</span>
                    </div>
                    {sub.error_output && (
                      <pre
                        className="constraints-box"
                        style={{ margin: 0, color: "var(--alert-danger-text)" }}
                      >
                        {sub.error_output}
                      </pre>
                    )}

                    {isExpanded && (
                      <div className="submission-code-panel">
                        {isLoadingDetail ? (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              color: "var(--text-secondary)",
                              fontSize: 12.5,
                            }}
                          >
                            <Loader2 size={14} className="spin" />
                            <span>Loading submitted code...</span>
                          </div>
                        ) : detailError ? (
                          <div className="alert alert--danger">
                            <AlertCircle size={14} />
                            <span>{detailError}</span>
                          </div>
                        ) : resolvedCode !== undefined ? (
                          <>
                            <div className="submission-code-panel__header">
                              <span>
                                {sub.status === "ACCEPTED"
                                  ? "Accepted Code"
                                  : "Submitted Code"}
                              </span>
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                style={{ padding: "2px 6px", fontSize: 11.5 }}
                                onClick={() =>
                                  void handleCopy(resolvedCode, `sub-${sub.id}`)
                                }
                              >
                                {copiedKey === `sub-${sub.id}` ? (
                                  <>
                                    <Check size={12} color="var(--success)" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    Copy code
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="submission-code-block">
                              <code>{resolvedCode}</code>
                            </pre>
                          </>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* HORIZONTAL RESIZER */}
      <div
        className="resizer-x"
        role="separator"
        aria-orientation="vertical"
        onMouseDown={startDrag}
      />

      {/* RIGHT PANE: Code Editor + Bottom Console */}
      <div className="editor-column">
        <section className="pane editor-pane">
          <div className="editor-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <select
                className="select"
                aria-label="Programming language"
                value={language}
                onChange={(e) =>
                  setLanguage(e.target.value as ProgrammingLanguage)
                }
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {getLanguageOption(language).extension}
              </span>
            </div>

            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleResetCode}
              title="Reset to starter template"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>

          <div className="editor-container">
            <CodeMirror
              value={code}
              height="100%"
              style={{ height: "100%" }}
              theme={theme === "dark" ? oneDark : "light"}
              extensions={editorExtensions}
              onChange={handleCodeChange}
              basicSetup={{
                lineNumbers: true,
                highlightActiveLineGutter: true,
                highlightActiveLine: true,
                foldGutter: true,
                autocompletion: true,
                bracketMatching: true,
                closeBrackets: true,
                indentOnInput: true,
              }}
            />
          </div>

          <div className="editor-footer">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setConsoleOpen((prev) => !prev)}
            >
              <Terminal size={14} />
              Console
              {consoleOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {isAuthenticated ? (
                <button
                  type="button"
                  className="btn btn--success btn--sm"
                  disabled={submitting}
                  onClick={() => void handleSubmit()}
                >
                  {submitting ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Play size={14} />
                  )}
                  {submitting ? "Submitting..." : "Submit"}
                </button>
              ) : (
                <Link
                  to="/login"
                  state={{ from: location.pathname }}
                  className="btn btn--primary btn--sm"
                >
                  Sign in to Submit
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* CONSOLE / TESTCASE & SUBMISSION RESULT */}
        {consoleOpen && (
          <section className="pane console-pane">
            <div className="pane-tabs">
              <div className="pane-tabs__list">
                <button
                  type="button"
                  className={`pane-tab ${consoleTab === "testcase" ? "pane-tab--active" : ""}`}
                  onClick={() => setConsoleTab("testcase")}
                >
                  Testcase
                </button>
                <button
                  type="button"
                  className={`pane-tab ${consoleTab === "result" ? "pane-tab--active" : ""}`}
                  onClick={() => setConsoleTab("result")}
                >
                  Submission Result
                </button>
              </div>
            </div>

            <div className="console-body">
              {consoleTab === "testcase" ? (
                sampleCases.length === 0 ? (
                  <span style={{ color: "var(--text-muted)" }}>
                    No sample test cases available for this problem.
                  </span>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {sampleCases.map((tc, index) => (
                        <button
                          key={tc.id}
                          type="button"
                          className={`pill-btn ${
                            activeCaseIndex === index ? "pill-btn--active" : ""
                          }`}
                          onClick={() => setActiveCaseIndex(index)}
                        >
                          Case {index + 1}
                        </button>
                      ))}
                    </div>

                    {activeCase && (
                      <div className="example-card" style={{ marginBottom: 0 }}>
                        <div className="example-card__line">
                          <span className="example-card__key">Input:</span>
                          <span className="example-card__val">
                            {activeCase.input}
                          </span>
                        </div>
                        <div className="example-card__line">
                          <span className="example-card__key">Expected:</span>
                          <span className="example-card__val">
                            {activeCase.expected_output}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )
              ) : submitError ? (
                <div className="alert alert--danger" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{submitError}</span>
                </div>
              ) : !activeSubmission ? (
                <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                  Submit your solution to see execution status and test case results.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <StatusBadge status={activeSubmission.status} />
                      <span
                        style={{
                          fontSize: 12,
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {activeSubmission.id}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => void handleRefreshActive()}
                    >
                      <RefreshCw size={13} className={polling ? "spin" : ""} />
                      {polling ? "Polling..." : "Check Status"}
                    </button>
                  </div>

                  <div className="submission-row__meta">
                    <span>Language: {activeSubmission.language}</span>
                    <span>
                      Passed: {activeSubmission.test_cases_passed}/
                      {activeSubmission.total_test_cases}
                    </span>
                    {activeSubmission.execution_time_ms !== null && (
                      <span>Runtime: {activeSubmission.execution_time_ms} ms</span>
                    )}
                    {activeSubmission.memory_usage_kb !== null && (
                      <span>Memory: {activeSubmission.memory_usage_kb} KB</span>
                    )}
                  </div>

                  {(activeSubmission.status === "QUEUED" ||
                    activeSubmission.status === "PENDING") &&
                    !polling && (
                      <div className="alert alert--info">
                        <span>
                          Submission is queued for execution. If no judge worker is running yet, it will remain in{" "}
                          <strong>{activeSubmission.status}</strong> status until processed.
                        </span>
                      </div>
                    )}

                  {activeSubmission.error_output && (
                    <pre
                      className="constraints-box"
                      style={{ margin: 0, color: "var(--alert-danger-text)" }}
                    >
                      {activeSubmission.error_output}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
