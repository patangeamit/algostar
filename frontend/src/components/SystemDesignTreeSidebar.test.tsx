import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { SystemDesignTreeNode } from "../types/api";
import { SystemDesignTreeSidebar } from "./SystemDesignTreeSidebar";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      getSystemDesignTree: vi.fn(),
    },
  };
});

const TREE: SystemDesignTreeNode[] = [
  {
    id: 1,
    title: "Case Study Walkthroughs",
    slug: "case-study-walkthroughs",
    parent_id: null,
    category: "QUESTION_WALKTHROUGH",
    estimated_read_minutes: 6,
    is_premium: false,
    is_locked: false,
    display_order: 1,
    children: [
      {
        id: 2,
        title: "Build WhatsApp",
        slug: "build-whatsapp",
        parent_id: 1,
        category: "QUESTION_WALKTHROUGH",
        estimated_read_minutes: 14,
        is_premium: false,
        is_locked: false,
        display_order: 2,
        children: [],
      },
      {
        id: 3,
        title: "Build YouTube",
        slug: "build-youtube",
        parent_id: 1,
        category: "QUESTION_WALKTHROUGH",
        estimated_read_minutes: 18,
        is_premium: true,
        is_locked: true,
        display_order: 3,
        children: [],
      },
    ],
  },
  {
    id: 4,
    title: "Consistent Hashing",
    slug: "consistent-hashing",
    parent_id: null,
    category: "CORE_CONCEPTS",
    estimated_read_minutes: 7,
    is_premium: false,
    is_locked: false,
    display_order: 10,
    children: [],
  },
];

describe("SystemDesignTreeSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getSystemDesignTree).mockResolvedValue(TREE);
  });

  it("renders nested hierarchy with lock icon on locked items and supports branch & panel collapse", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SystemDesignTreeSidebar activeSlug="build-whatsapp" />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Case Study Walkthroughs")).toBeInTheDocument();
    expect(screen.getByText("Question Walkthrough")).toBeInTheDocument();
    expect(screen.getByText("Core Concepts")).toBeInTheDocument();
    expect(screen.getByText("Consistent Hashing")).toBeInTheDocument();
    expect(screen.getByText("Build WhatsApp")).toBeInTheDocument();
    const youtubeLink = screen.getByRole("link", { name: /build youtube/i });
    expect(within(youtubeLink).getByLabelText("Locked")).toBeInTheDocument();

    const whatsappLink = screen.getByRole("link", { name: /build whatsapp/i });
    expect(within(whatsappLink).queryByLabelText("Locked")).not.toBeInTheDocument();

    // Collapse branch
    await user.click(
      screen.getByRole("button", { name: /toggle case study walkthroughs/i }),
    );
    expect(screen.queryByText("Build WhatsApp")).not.toBeInTheDocument();

    // Re-expand branch
    await user.click(
      screen.getByRole("button", { name: /toggle case study walkthroughs/i }),
    );
    expect(screen.getByText("Build WhatsApp")).toBeInTheDocument();

    // Collapse entire side panel
    await user.click(screen.getByRole("button", { name: /collapse topics sidebar/i }));
    expect(screen.queryByText("Case Study Walkthroughs")).not.toBeInTheDocument();

    // Expand side panel again
    await user.click(screen.getByRole("button", { name: /expand topics sidebar/i }));
    expect(screen.getByText("Case Study Walkthroughs")).toBeInTheDocument();
  });
});
