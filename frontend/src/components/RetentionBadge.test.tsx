import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RetentionBadge } from "./RetentionBadge";

describe("RetentionBadge", () => {
  it("renders UNSOLVED state in compact and full modes", () => {
    const { rerender } = render(
      <RetentionBadge
        compact
        retention={{
          status: "UNSOLVED",
          last_solved_at: null,
          expires_at: null,
          solve_count: 0,
          retention_days: 20,
          days_remaining: null,
        }}
      />,
    );
    expect(screen.getByText("—")).toBeInTheDocument();

    rerender(
      <RetentionBadge
        retention={{
          status: "UNSOLVED",
          last_solved_at: null,
          expires_at: null,
          solve_count: 0,
          retention_days: 12,
          days_remaining: null,
        }}
      />,
    );
    expect(screen.getByText("Unsolved · 12d window")).toBeInTheDocument();
  });

  it("renders SOLVED state with days remaining and tooltip", () => {
    const { rerender } = render(
      <RetentionBadge
        compact
        retention={{
          status: "SOLVED",
          last_solved_at: "2026-12-01T00:00:00Z",
          expires_at: "2026-12-21T00:00:00Z",
          solve_count: 2,
          retention_days: 20,
          days_remaining: 14,
        }}
      />,
    );
    const compactBadge = screen.getByText("14d left");
    expect(compactBadge).toBeInTheDocument();
    expect(compactBadge).toHaveAttribute("title", expect.stringContaining("Solved 2x"));

    rerender(
      <RetentionBadge
        retention={{
          status: "SOLVED",
          last_solved_at: "2026-12-01T00:00:00Z",
          expires_at: "2026-12-21T00:00:00Z",
          solve_count: 2,
          retention_days: 20,
          days_remaining: 14,
        }}
      />,
    );
    expect(screen.getByText("Solved · 14d left")).toBeInTheDocument();
  });

  it("renders DUE state in compact and full modes", () => {
    const { rerender } = render(
      <RetentionBadge
        compact
        retention={{
          status: "DUE",
          last_solved_at: "2026-11-20T00:00:00Z",
          expires_at: "2026-11-27T00:00:00Z",
          solve_count: 1,
          retention_days: 7,
          days_remaining: 0,
        }}
      />,
    );
    expect(screen.getByText("Due")).toBeInTheDocument();

    rerender(
      <RetentionBadge
        retention={{
          status: "DUE",
          last_solved_at: "2026-11-20T00:00:00Z",
          expires_at: "2026-11-27T00:00:00Z",
          solve_count: 1,
          retention_days: 7,
          days_remaining: 0,
        }}
      />,
    );
    expect(screen.getByText("Due for revision")).toBeInTheDocument();
  });
});
