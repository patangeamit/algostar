import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, tokenStorage } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { ThemeProvider } from "../context/ThemeContext";
import { Navbar } from "./Navbar";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      getMe: vi.fn(),
      updateTheme: vi.fn(),
    },
  };
});

function renderNavbar() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <ThemeProvider>
          <Navbar />
        </ThemeProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Navbar dark mode toggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.clear();
    localStorage.removeItem("algostar.theme");
    delete document.documentElement.dataset.theme;
  });

  it("toggles theme locally when unauthenticated without calling backend", async () => {
    const user = userEvent.setup();
    renderNavbar();

    expect(document.documentElement.dataset.theme).toBe("dark");
    const button = screen.getByRole("button", { name: /switch to light mode/i });

    await user.click(button);

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("algostar.theme")).toBe("light");
    expect(
      screen.getByRole("button", { name: /switch to dark mode/i }),
    ).toBeInTheDocument();
    expect(api.getMe).not.toHaveBeenCalled();
    expect(api.updateTheme).not.toHaveBeenCalled();
  });

  it("loads saved theme from user profile and persists toggles to backend", async () => {
    const user = userEvent.setup();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "theme@example.com");
    vi.mocked(api.getMe).mockResolvedValue({
      id: 1,
      email: "theme@example.com",
      theme: "light",
    });
    vi.mocked(api.updateTheme).mockResolvedValue({
      id: 1,
      email: "theme@example.com",
      theme: "dark",
    });

    renderNavbar();

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe("light");
    });
    expect(api.getMe).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /switch to dark mode/i }));

    await waitFor(() => {
      expect(api.updateTheme).toHaveBeenCalledWith("dark");
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("algostar.theme")).toBe("dark");
  });
});
