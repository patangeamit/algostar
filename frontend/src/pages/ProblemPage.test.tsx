import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { ThemeProvider } from "../context/ThemeContext";
import { ProblemPage } from "../pages/ProblemPage";
import { api, ApiError, tokenStorage } from "../api/client";
import type { Problem, SubmissionDetail } from "../types/api";

vi.mock("@uiw/react-codemirror", () => ({
  default: ({
    value,
    theme,
    onChange,
  }: {
    value: string;
    theme?: unknown;
    onChange: (val: string) => void;
  }) => (
    <textarea
      aria-label="Code editor"
      data-editor-theme={typeof theme === "string" ? theme : "dark-extension"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      getMe: vi.fn(),
      updateTheme: vi.fn(),
      getProblem: vi.fn(),
      createSubmission: vi.fn(),
      listSubmissions: vi.fn(),
      getSubmission: vi.fn(),
    },
  };
});

const PROBLEM: Problem = {
  id: 10,
  title: "Coin Change",
  slug: "coin-change",
  description: "Return fewest coins to make up amount.",
  guide: "## Intuition\n\nUse bottom-up `dp[amount]`.\n\n- Time: `O(amount * n)`",
  difficulty: "MEDIUM",
  constraints: "1 <= coins.length <= 12",
  tags: ["dynamic-programming"],
  is_published: true,
  sample_test_cases: [
    { id: 1, input: "[1, 2, 5]\n11", expected_output: "3", weight: 1 },
    { id: 2, input: "[2]\n3", expected_output: "-1", weight: 1 },
  ],
  retention: {
    status: "DUE",
    last_solved_at: "2026-11-20T00:00:00Z",
    expires_at: "2026-12-02T00:00:00Z",
    solve_count: 1,
    retention_days: 12,
    days_remaining: 0,
  },
};

function renderWorkspace() {
  return render(
    <MemoryRouter initialEntries={["/problems/coin-change"]}>
      <AuthProvider>
        <ThemeProvider>
          <Routes>
            <Route path="/problems/:slug" element={<ProblemPage />} />
          </Routes>
        </ThemeProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("ProblemPage actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "dev@example.com");
    vi.mocked(api.getMe).mockResolvedValue({
      id: 1,
      email: "dev@example.com",
      theme: "dark",
      is_premium: false,
      premium_until: null,
    });
    vi.mocked(api.getProblem).mockResolvedValue(PROBLEM);
    vi.mocked(api.listSubmissions).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });
  });

  it("loads problem details, switches test cases, switches language, and persists code drafts", async () => {
    const user = userEvent.setup();
    renderWorkspace();

    expect(await screen.findByText(/10\. Coin Change/)).toBeInTheDocument();
    expect(screen.getByText(/due for revision/i)).toBeInTheDocument();

    // Switch sample testcase in console
    await user.click(screen.getByRole("button", { name: "Case 2" }));
    expect(screen.getAllByText("-1")).toHaveLength(2);

    // Edit Python code and verify draft saved to localStorage
    const editor = screen.getByLabelText("Code editor");
    await user.clear(editor);
    await user.type(editor, "print(3)");
    expect(localStorage.getItem("algostar.draft.coin-change.python")).toBe("print(3)");

    // Switch language to C++ and verify template loads
    await user.selectOptions(screen.getByLabelText(/programming language/i), "cpp");
    expect((screen.getByLabelText("Code editor") as HTMLTextAreaElement).value).toContain(
      "#include <iostream>",
    );

    // Reset Python template after switching back
    await user.selectOptions(screen.getByLabelText(/programming language/i), "python");
    expect((screen.getByLabelText("Code editor") as HTMLTextAreaElement).value).toBe("print(3)");
    await user.click(screen.getByRole("button", { name: /reset/i }));
    expect((screen.getByLabelText("Code editor") as HTMLTextAreaElement).value).toContain(
      "def solve()",
    );
  });

  it("submits code, polls/refreshes result, and loads submission history tab", async () => {
    const user = userEvent.setup();
    const queuedSub: SubmissionDetail = {
      id: "sub-123",
      problem_id: 10,
      language: "python",
      status: "QUEUED",
      execution_time_ms: null,
      memory_usage_kb: null,
      error_output: "",
      test_cases_passed: 0,
      total_test_cases: 4,
      created_at: "2026-12-06T12:00:00Z",
      updated_at: "2026-12-06T12:00:00Z",
    };
    const acceptedSub: SubmissionDetail = {
      ...queuedSub,
      status: "ACCEPTED",
      test_cases_passed: 4,
      execution_time_ms: 18,
    };

    vi.mocked(api.createSubmission).mockResolvedValue(queuedSub);
    vi.mocked(api.getSubmission).mockResolvedValue(acceptedSub);
    vi.mocked(api.listSubmissions).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [acceptedSub],
    });

    renderWorkspace();
    await screen.findByText(/10\. Coin Change/);

    await user.click(screen.getByRole("button", { name: /^submit$/i }));

    await waitFor(() => {
      expect(api.createSubmission).toHaveBeenCalledWith(
        expect.objectContaining({
          problem_id: 10,
          language: "python",
        }),
      );
    });
    expect(await screen.findByText("Queued")).toBeInTheDocument();

    // Manual status check transitions to Accepted and refreshes problem retention
    await user.click(screen.getByRole("button", { name: /polling\.\.\.|check status/i }));
    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    expect(api.getProblem).toHaveBeenCalledTimes(2);

    // Switch to Submissions tab on left pane
    await user.click(screen.getByRole("button", { name: /submissions/i }));
    expect(await screen.findByText(/cases: 4\/4/i)).toBeInTheDocument();
  });

  it("displays submission errors when backend returns 503", async () => {
    const user = userEvent.setup();
    vi.mocked(api.createSubmission).mockRejectedValue(
      new ApiError("Unable to queue submission", 503, { submission_id: "sub-503" }),
    );

    renderWorkspace();
    await screen.findByText(/10\. Coin Change/);

    await user.click(screen.getByRole("button", { name: /^submit$/i }));

    expect(
      await screen.findByText(/unable to queue submission \(submission id: sub-503\)/i),
    ).toBeInTheDocument();
  });

  it("expands a submission card to fetch and display accepted code, caches it, and handles detail errors", async () => {
    const user = userEvent.setup();
    const acceptedSummary: SubmissionDetail = {
      id: "sub-acc-1",
      problem_id: 10,
      language: "python",
      status: "ACCEPTED",
      execution_time_ms: 14,
      memory_usage_kb: 12000,
      error_output: "",
      test_cases_passed: 4,
      total_test_cases: 4,
      created_at: "2026-12-06T12:00:00Z",
      updated_at: "2026-12-06T12:00:01Z",
    };
    const failedSummary: SubmissionDetail = {
      id: "sub-err-2",
      problem_id: 10,
      language: "python",
      status: "WRONG_ANSWER",
      execution_time_ms: 10,
      memory_usage_kb: 11000,
      error_output: "Expected 3, got 2",
      test_cases_passed: 2,
      total_test_cases: 4,
      created_at: "2026-12-06T11:55:00Z",
      updated_at: "2026-12-06T11:55:01Z",
    };

    vi.mocked(api.listSubmissions).mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [acceptedSummary, failedSummary],
    });
    vi.mocked(api.getSubmission)
      .mockResolvedValueOnce({
        ...acceptedSummary,
        code: "def coin_change():\n    return 3",
      })
      .mockRejectedValueOnce(new ApiError("Could not fetch code", 500, {}));

    renderWorkspace();
    await screen.findByText(/10\. Coin Change/);

    await user.click(screen.getByRole("button", { name: /submissions/i }));
    await screen.findByText(/cases: 4\/4/i);

    const expandButtons = screen.getAllByRole("button", {
      name: /expand submission code/i,
    });
    expect(expandButtons).toHaveLength(2);

    // Expand accepted submission card -> fetches detail and shows code in same panel
    await user.click(expandButtons[0]);
    expect(await screen.findByText(/accepted code/i)).toBeInTheDocument();
    expect(screen.getByText(/def coin_change\(\):/)).toBeInTheDocument();
    expect(api.getSubmission).toHaveBeenCalledWith("sub-acc-1");

    // Collapse and re-expand -> uses cached code without re-fetching
    await user.click(
      screen.getByRole("button", { name: /collapse submission code/i }),
    );
    expect(screen.queryByText(/def coin_change\(\):/)).not.toBeInTheDocument();

    await user.click(
      screen.getAllByRole("button", { name: /expand submission code/i })[0],
    );
    expect(screen.getByText(/def coin_change\(\):/)).toBeInTheDocument();
    expect(api.getSubmission).toHaveBeenCalledTimes(1);

    // Expanding second submission when detail fetch fails shows inline error
    await user.click(
      screen.getByRole("button", { name: /expand submission code/i }),
    );
    expect(await screen.findByText(/could not fetch code/i)).toBeInTheDocument();
  });

  it("updates retention badge in header when refreshed submission is ACCEPTED", async () => {
    const user = userEvent.setup();
    const queuedSub: SubmissionDetail = {
      id: "sub-ret-1",
      problem_id: 10,
      language: "python",
      status: "QUEUED",
      execution_time_ms: null,
      memory_usage_kb: null,
      error_output: "",
      test_cases_passed: 0,
      total_test_cases: 4,
      created_at: "2026-12-06T12:00:00Z",
      updated_at: "2026-12-06T12:00:00Z",
    };

    vi.mocked(api.getProblem)
      .mockResolvedValueOnce(PROBLEM)
      .mockResolvedValueOnce({
        ...PROBLEM,
        retention: {
          status: "SOLVED",
          last_solved_at: "2026-12-06T12:00:05Z",
          expires_at: "2026-12-18T12:00:05Z",
          solve_count: 2,
          retention_days: 12,
          days_remaining: 12,
        },
      });
    vi.mocked(api.createSubmission).mockResolvedValue(queuedSub);
    vi.mocked(api.getSubmission).mockResolvedValue({
      ...queuedSub,
      status: "ACCEPTED",
      test_cases_passed: 4,
    });

    renderWorkspace();
    expect(await screen.findByText(/due for revision/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^submit$/i }));
    await screen.findByText("Queued");

    await user.click(screen.getByRole("button", { name: /polling\.\.\.|check status/i }));
    expect(await screen.findByText(/solved · 12d left/i)).toBeInTheDocument();
  });

  it("syncs CodeMirror theme with user light theme preference", async () => {
    vi.mocked(api.getMe).mockResolvedValue({
      id: 1,
      email: "dev@example.com",
      theme: "light",
      is_premium: false,
      premium_until: null,
    });

    renderWorkspace();
    const editor = await screen.findByLabelText("Code editor");
    await waitFor(() => {
      expect(editor).toHaveAttribute("data-editor-theme", "light");
    });
  });

  it("renders the markdown Guide tab next to Description and Submissions, and handles empty guides", async () => {
    const user = userEvent.setup();
    renderWorkspace();

    await screen.findByText(/10\. Coin Change/);

    await user.click(screen.getByRole("button", { name: /^guide$/i }));

    expect(screen.getByRole("heading", { name: "Intuition" })).toBeInTheDocument();
    expect(screen.getByText("dp[amount]")).toBeInTheDocument();
    expect(screen.getByText("O(amount * n)")).toBeInTheDocument();

    cleanup();

    // Verify empty guide fallback on fresh mount
    vi.mocked(api.getProblem).mockResolvedValueOnce({
      ...PROBLEM,
      guide: "",
    });
    renderWorkspace();
    await screen.findByText(/10\. Coin Change/);
    await user.click(screen.getByRole("button", { name: /^guide$/i }));
    expect(
      screen.getByText(/no guide has been written for this problem yet/i),
    ).toBeInTheDocument();
  });

  it("keeps the workspace mounted without full-screen reload when switching problems", async () => {
    const user = userEvent.setup();
    const secondProblem: Problem = {
      ...PROBLEM,
      id: 11,
      title: "Two Sum",
      slug: "two-sum",
      description: "Find two numbers adding up to target.",
    };
    vi.mocked(api.getProblem)
      .mockResolvedValueOnce(PROBLEM)
      .mockResolvedValueOnce(secondProblem);

    render(
      <MemoryRouter initialEntries={["/problems/coin-change"]}>
        <AuthProvider>
          <ThemeProvider>
            <Link to="/problems/two-sum">Switch to Two Sum</Link>
            <Routes>
              <Route path="/problems/:slug" element={<ProblemPage />} />
            </Routes>
          </ThemeProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const editorBefore = await screen.findByLabelText("Code editor");
    expect(screen.getByText(/10\. Coin Change/)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Switch to Two Sum" }));

    expect(await screen.findByText(/11\. Two Sum/)).toBeInTheDocument();
    expect(screen.getByLabelText("Code editor")).toBe(editorBefore);
    expect(screen.queryByText(/loading problem\.\.\./i)).not.toBeInTheDocument();
  });

  it("loads per-problem starter_code across languages and resets to problem starter template", async () => {
    const user = userEvent.setup();
    localStorage.clear();
    vi.mocked(api.getProblem).mockResolvedValueOnce({
      ...PROBLEM,
      starter_code: {
        python: "def coin_change(coins, amount):\n    return -1\n",
        cpp: "int coinChange() { return -1; }\n",
      },
    });

    renderWorkspace();

    const editor = await screen.findByLabelText("Code editor");
    await waitFor(() => {
      expect(editor).toHaveValue("def coin_change(coins, amount):\n    return -1\n");
    });

    await user.selectOptions(screen.getByLabelText(/language/i), "cpp");
    await waitFor(() => {
      expect(editor).toHaveValue("int coinChange() { return -1; }\n");
    });

    await user.clear(editor);
    await user.type(editor, "// custom edit");
    expect(editor).toHaveValue("// custom edit");

    await user.click(screen.getByTitle(/reset to starter template/i));
    expect(editor).toHaveValue("int coinChange() { return -1; }\n");
  });
});
