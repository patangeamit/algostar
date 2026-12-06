import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { ProblemPage } from "../pages/ProblemPage";
import { api, ApiError, tokenStorage } from "../api/client";
import type { Problem, SubmissionDetail } from "../types/api";

vi.mock("@uiw/react-codemirror", () => ({
  default: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (val: string) => void;
  }) => (
    <textarea
      aria-label="Code editor"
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
        <Routes>
          <Route path="/problems/:slug" element={<ProblemPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("ProblemPage actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "dev@example.com");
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
});
