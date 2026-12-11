import { render, screen, waitFor } from "@testing-library/react";
import mermaid from "mermaid";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { ThemeProvider } from "../context/ThemeContext";
import { MarkdownRenderer } from "./MarkdownRenderer";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    parse: vi.fn(),
    render: vi.fn(),
  },
}));

describe("MarkdownRenderer Mermaid handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = "";
  });

  it("parses with suppressErrors and renders SVG when valid", async () => {
    vi.mocked(mermaid.parse).mockResolvedValue({ diagramType: "flowchart-v2" } as never);
    vi.mocked(mermaid.render).mockResolvedValue({
      svg: '<svg data-testid="rendered-mermaid"><text>OK</text></svg>',
      diagramType: "flowchart-v2",
    } as never);

    render(
      <AuthProvider>
        <ThemeProvider>
          <MarkdownRenderer content={"```mermaid\nflowchart LR\n  A --> B\n```"} />
        </ThemeProvider>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("rendered-mermaid")).toBeInTheDocument();
    });

    expect(mermaid.parse).toHaveBeenCalledWith("flowchart LR\n  A --> B", {
      suppressErrors: true,
    });
  });

  it("falls back to raw source without rendering if parse returns false", async () => {
    vi.mocked(mermaid.parse).mockResolvedValue(false as never);

    render(
      <AuthProvider>
        <ThemeProvider>
          <MarkdownRenderer content={"```mermaid\nsequenceDiagram\n  API->>DB: bad;\n```"} />
        </ThemeProvider>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/API->>DB: bad;/)).toBeInTheDocument();
    });

    expect(mermaid.render).not.toHaveBeenCalled();
  });

  it("falls back to raw source and removes orphaned document.body nodes on error", async () => {
    vi.mocked(mermaid.parse).mockResolvedValue(true as never);
    vi.mocked(mermaid.render).mockImplementation(async (diagramId) => {
      const bomb = document.createElement("div");
      bomb.id = `d${diagramId}`;
      bomb.textContent = "Syntax error in text";
      document.body.appendChild(bomb);
      throw new Error("Parse error");
    });

    render(
      <AuthProvider>
        <ThemeProvider>
          <MarkdownRenderer content={"```mermaid\nsequenceDiagram\n  API->>DB: broken;\n```"} />
        </ThemeProvider>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/API->>DB: broken;/)).toBeInTheDocument();
    });

    expect(document.querySelector('[id^="dmermaid-"]')).toBeNull();
  });
});
