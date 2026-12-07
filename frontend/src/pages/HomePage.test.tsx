import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { HomePage } from "../pages/HomePage";
import { api, tokenStorage } from "../api/client";
import type { Problem } from "../types/api";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      listProblems: vi.fn(),
      listSystemDesignArticles: vi.fn(),
      getSystemDesignTree: vi.fn(),
    },
  };
});

const SAMPLE_PROBLEMS: Problem[] = [
  {
    id: 1,
    title: "Two Sum",
    slug: "two-sum",
    description: "Find two numbers.",
    difficulty: "EASY",
    constraints: "2 <= n <= 10^4",
    tags: ["arrays", "hash-map"],
    is_published: true,
    sample_test_cases: [],
    retention: {
      status: "SOLVED",
      last_solved_at: "2026-12-01T00:00:00Z",
      expires_at: "2026-12-21T00:00:00Z",
      solve_count: 1,
      retention_days: 20,
      days_remaining: 15,
    },
  },
  {
    id: 2,
    title: "Word Ladder",
    slug: "word-ladder",
    description: "Shortest word sequence.",
    difficulty: "HARD",
    constraints: "1 <= n <= 5000",
    tags: ["bfs", "graphs"],
    is_published: true,
    sample_test_cases: [],
    retention: {
      status: "DUE",
      last_solved_at: "2026-11-20T00:00:00Z",
      expires_at: "2026-11-27T00:00:00Z",
      solve_count: 1,
      retention_days: 7,
      days_remaining: 0,
    },
  },
];

function renderHome(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <HomePage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("HomePage actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows sign-in gate and avoids calling problems API when unauthenticated", () => {
    renderHome();

    expect(screen.getByText(/sign in to browse problems/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
    expect(api.listProblems).not.toHaveBeenCalled();
  });

  it("renders problems without stats summary grid and filters by difficulty, retention, tag, and search", async () => {
    const user = userEvent.setup();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "user@example.com");
    vi.mocked(api.listProblems).mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: SAMPLE_PROBLEMS,
    });

    renderHome();

    expect(await screen.findByText("Two Sum")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText("Word Ladder")).toBeInTheDocument();
    expect(screen.queryByText(/matching problems/i)).not.toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("15d left")).toBeInTheDocument();
    expect(within(table).getByText("Due")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /revise/i })).toHaveAttribute(
      "href",
      "/problems/word-ladder",
    );

    // Search filters client-side immediately
    await user.type(screen.getByLabelText(/search problems/i), "ladder");
    expect(screen.queryByText("Two Sum")).not.toBeInTheDocument();
    expect(screen.getByText("Word Ladder")).toBeInTheDocument();

    // Difficulty filter triggers backend query
    await user.click(screen.getByRole("button", { name: "Hard" }));
    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith(
        expect.objectContaining({ difficulty: "HARD", page: 1 }),
      );
    });

    // Retention filter triggers backend query
    await user.click(screen.getByRole("button", { name: "Due" }));
    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith(
        expect.objectContaining({ difficulty: "HARD", retention: "due", page: 1 }),
      );
    });

    // Tag filter triggers backend query
    await user.click(screen.getAllByRole("button", { name: "graphs" })[0]);
    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith(
        expect.objectContaining({ tags: "graphs", page: 1 }),
      );
    });

    // Reset clears all filters
    await user.click(screen.getByRole("button", { name: /reset/i }));
    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith({
        page: 1,
        page_size: 20,
        difficulty: undefined,
        tags: undefined,
        retention: undefined,
      });
    });
  });

  it("navigates across pages when next and previous are clicked", async () => {
    const user = userEvent.setup();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "user@example.com");
    vi.mocked(api.listProblems).mockResolvedValue({
      count: 25,
      next: "http://localhost/api/problems/?page=2",
      previous: null,
      results: [SAMPLE_PROBLEMS[0]],
    });

    renderHome();
    await screen.findByText("Two Sum");

    await user.click(screen.getByRole("button", { name: /next/i }));

    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      );
    });
  });

  it("supports Solved and Unsolved retention filters and renders unsolved rows", async () => {
    const user = userEvent.setup();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "user@example.com");
    vi.mocked(api.listProblems).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          ...SAMPLE_PROBLEMS[0],
          id: 3,
          title: "Merge Intervals",
          slug: "merge-intervals",
          retention: {
            status: "UNSOLVED",
            last_solved_at: null,
            expires_at: null,
            solve_count: 0,
            retention_days: 12,
            days_remaining: null,
          },
        },
      ],
    });

    renderHome();
    await screen.findByText("Merge Intervals");

    const table = screen.getByRole("table");
    expect(within(table).getByText("—")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^solve$/i })).toHaveAttribute(
      "href",
      "/problems/merge-intervals",
    );

    await user.click(screen.getByRole("button", { name: "Solved" }));
    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith(
        expect.objectContaining({ retention: "solved", page: 1 }),
      );
    });

    await user.click(screen.getByRole("button", { name: "Unsolved" }));
    await waitFor(() => {
      expect(api.listProblems).toHaveBeenLastCalledWith(
        expect.objectContaining({ retention: "unsolved", page: 1 }),
      );
    });
  });

  it("renders System Design tab via URL query with tree sidebar and filters", async () => {
    const user = userEvent.setup();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "user@example.com");
    vi.mocked(api.getSystemDesignTree).mockResolvedValue([
      {
        id: 1,
        title: "Build WhatsApp",
        slug: "build-whatsapp",
        parent_id: null,
        category: "QUESTION_WALKTHROUGH",
        estimated_read_minutes: 14,
        is_premium: false,
        is_locked: false,
        display_order: 1,
        children: [],
      },
      {
        id: 2,
        title: "Consistent Hashing",
        slug: "consistent-hashing",
        parent_id: null,
        category: "CORE_CONCEPTS",
        estimated_read_minutes: 10,
        is_premium: true,
        is_locked: true,
        display_order: 2,
        children: [],
      },
    ]);
    vi.mocked(api.listSystemDesignArticles).mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          title: "Build WhatsApp",
          slug: "build-whatsapp",
          parent_id: null,
          parent_slug: null,
          category: "QUESTION_WALKTHROUGH",
          summary: "Real-time 1:1 messaging.",
          tags: ["websockets"],
          estimated_read_minutes: 14,
          is_premium: false,
          is_locked: false,
          display_order: 1,
          is_published: true,
          updated_at: "2026-12-07T00:00:00Z",
        },
        {
          id: 2,
          title: "Consistent Hashing",
          slug: "consistent-hashing",
          parent_id: null,
          parent_slug: null,
          category: "CORE_CONCEPTS",
          summary: "Hash rings and virtual nodes.",
          tags: ["caching"],
          estimated_read_minutes: 10,
          is_premium: true,
          is_locked: true,
          display_order: 2,
          is_published: true,
          updated_at: "2026-12-07T00:00:00Z",
        },
      ],
    });

    renderHome("/?tab=system-design");

    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(await screen.findByText("Real-time 1:1 messaging.")).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: /system design topics/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^read$/i })).toHaveAttribute(
      "href",
      "/system-design/build-whatsapp",
    );
    expect(screen.getByRole("link", { name: /^preview$/i })).toHaveAttribute(
      "href",
      "/system-design/consistent-hashing",
    );

    expect(screen.getByRole("button", { name: "Key Technologies" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Patterns" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Advanced Topics" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Question Walkthrough" }));
    await waitFor(() => {
      expect(api.listSystemDesignArticles).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: "QUESTION_WALKTHROUGH", page: 1 }),
      );
    });

    await user.click(screen.getByRole("button", { name: "Pro" }));
    await waitFor(() => {
      expect(api.listSystemDesignArticles).toHaveBeenLastCalledWith(
        expect.objectContaining({
          category: "QUESTION_WALKTHROUGH",
          is_premium: "true",
          page: 1,
        }),
      );
    });
  });

  it("defaults root / to System Design when VITE_ENABLE_DSA is false", async () => {
    vi.stubEnv("VITE_ENABLE_DSA", "false");
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "user@example.com");
    vi.mocked(api.getSystemDesignTree).mockResolvedValue([]);
    vi.mocked(api.listSystemDesignArticles).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    renderHome("/");

    expect(await screen.findByRole("heading", { name: "System Design" })).toBeInTheDocument();
    expect(api.listProblems).not.toHaveBeenCalled();
    expect(api.listSystemDesignArticles).toHaveBeenCalled();
  });
});
