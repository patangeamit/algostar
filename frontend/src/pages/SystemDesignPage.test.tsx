import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import mermaid from "mermaid";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, tokenStorage } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { SystemDesignProvider } from "../context/SystemDesignContext";
import { ThemeProvider } from "../context/ThemeContext";
import { SystemDesignPage } from "../pages/SystemDesignPage";
import type { SystemDesignArticleDetail } from "../types/api";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn().mockResolvedValue({
      svg: '<svg data-testid="mock-mermaid-svg"><text>Diagram</text></svg>',
    }),
  },
}));

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      getMe: vi.fn(),
      getSystemDesignArticle: vi.fn(),
      getSystemDesignTree: vi.fn(),
    },
  };
});

function renderArticle(slug = "build-whatsapp") {
  return render(
    <MemoryRouter initialEntries={[`/system-design/${slug}`]}>
      <AuthProvider>
        <ThemeProvider>
          <SystemDesignProvider>
            <Routes>
              <Route path="/system-design/:slug" element={<SystemDesignPage />} />
            </Routes>
          </SystemDesignProvider>
        </ThemeProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("SystemDesignPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "reader@example.com");
    vi.mocked(api.getMe).mockResolvedValue({
      id: 1,
      email: "reader@example.com",
      theme: "dark",
      is_premium: false,
      premium_until: null,
    });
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
        title: "Build YouTube",
        slug: "build-youtube",
        parent_id: null,
        category: "QUESTION_WALKTHROUGH",
        estimated_read_minutes: 18,
        is_premium: true,
        is_locked: true,
        display_order: 2,
        children: [],
      },
    ]);
  });

  it("renders unlocked markdown essay and mermaid architecture diagram", async () => {
    const article: SystemDesignArticleDetail = {
      id: 1,
      title: "Build WhatsApp",
      slug: "build-whatsapp",
      parent_id: null,
      parent_slug: null,
      category: "QUESTION_WALKTHROUGH",
      summary: "Real-time chat design.",
      preview_markdown: "Preview text.",
      content: "## Architecture\n\n```mermaid\nflowchart LR\n  A-->B\n```\n",
      tags: ["websockets"],
      estimated_read_minutes: 14,
      is_premium: false,
      is_locked: false,
      display_order: 1,
      is_published: true,
      updated_at: "2026-12-07T00:00:00Z",
    };
    vi.mocked(api.getSystemDesignArticle).mockResolvedValue(article);

    renderArticle("build-whatsapp");

    expect(
      await screen.findByRole("heading", { name: "Build WhatsApp" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Architecture" })).toBeInTheDocument();

    await waitFor(() => {
      expect(mermaid.initialize).toHaveBeenCalledWith(
        expect.objectContaining({ theme: "dark", securityLevel: "strict" }),
      );
      expect(screen.getByTestId("mock-mermaid-svg")).toBeInTheDocument();
    });
  });

  it("renders preview and paywall gate when locked, and unlocks on Check Pro Access", async () => {
    const user = userEvent.setup();
    const lockedArticle: SystemDesignArticleDetail = {
      id: 2,
      title: "Build YouTube",
      slug: "build-youtube",
      parent_id: null,
      parent_slug: null,
      category: "QUESTION_WALKTHROUGH",
      summary: "Global video streaming.",
      preview_markdown: "## Free Preview\n\nChunked upload intro.",
      content: null,
      tags: ["cdn"],
      estimated_read_minutes: 18,
      is_premium: true,
      is_locked: true,
      display_order: 2,
      is_published: true,
      updated_at: "2026-12-07T00:00:00Z",
    };
    const unlockedArticle: SystemDesignArticleDetail = {
      ...lockedArticle,
      is_locked: false,
      content: "## Transcoding DAG\n\nFull Pro essay content.",
    };

    vi.mocked(api.getSystemDesignArticle)
      .mockResolvedValueOnce(lockedArticle)
      .mockResolvedValueOnce(unlockedArticle);

    renderArticle("build-youtube");

    expect(await screen.findByText(/unlock with algostar pro/i)).toBeInTheDocument();
    expect(screen.getByText(/chunked upload intro/i)).toBeInTheDocument();
    expect(screen.queryByText(/full pro essay content/i)).not.toBeInTheDocument();

    vi.mocked(api.getMe).mockResolvedValueOnce({
      id: 1,
      email: "reader@example.com",
      theme: "dark",
      is_premium: true,
      premium_until: null,
    });

    await user.click(screen.getByRole("button", { name: /check pro access/i }));

    expect(await screen.findByText(/full pro essay content/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/unlock with algostar pro/i),
    ).not.toBeInTheDocument();
  });

  it("navigates between articles without re-fetching tree or unmounting sidebar, and caches articles", async () => {
    const user = userEvent.setup();
    const whatsapp: SystemDesignArticleDetail = {
      id: 1,
      title: "Build WhatsApp",
      slug: "build-whatsapp",
      parent_id: null,
      parent_slug: null,
      category: "QUESTION_WALKTHROUGH",
      summary: "Real-time chat.",
      preview_markdown: "",
      content: "WhatsApp essay body.",
      tags: ["chat"],
      estimated_read_minutes: 14,
      is_premium: false,
      is_locked: false,
      display_order: 1,
      is_published: true,
      updated_at: "2026-12-07T00:00:00Z",
    };
    const youtube: SystemDesignArticleDetail = {
      ...whatsapp,
      id: 2,
      title: "Build YouTube",
      slug: "build-youtube",
      summary: "Global video streaming.",
      content: "YouTube essay body.",
    };

    vi.mocked(api.getSystemDesignArticle)
      .mockResolvedValueOnce(whatsapp)
      .mockResolvedValueOnce(youtube);

    renderArticle("build-whatsapp");

    expect(await screen.findByText("WhatsApp essay body.")).toBeInTheDocument();
    expect(api.getSystemDesignTree).toHaveBeenCalledTimes(1);

    // Click second article in sidebar
    await user.click(screen.getByRole("link", { name: /build youtube/i }));
    expect(await screen.findByText("YouTube essay body.")).toBeInTheDocument();

    // Tree sidebar did not re-fetch or reload
    expect(api.getSystemDesignTree).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/loading topics\.\.\./i)).not.toBeInTheDocument();

    // Navigating back serves WhatsApp from cache without another API call
    await user.click(screen.getByRole("link", { name: /build whatsapp/i }));
    expect(await screen.findByText("WhatsApp essay body.")).toBeInTheDocument();
    expect(api.getSystemDesignArticle).toHaveBeenCalledTimes(2);
  });
});
