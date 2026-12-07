import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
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

  afterEach(() => {
    vi.unstubAllEnvs();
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
      is_premium: false,
      premium_until: null,
    });
    vi.mocked(api.updateTheme).mockResolvedValue({
      id: 1,
      email: "theme@example.com",
      theme: "dark",
      is_premium: false,
      premium_until: null,
    });

    renderNavbar();

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe("light");
    });
    expect(api.getMe).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /switch to dark mode/i }));

    await waitFor(() => {
      expect(api.updateTheme).toHaveBeenCalledWith("dark");
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("algostar.theme")).toBe("dark");
  });

  it("renders Problems and System Design links in sticky header and highlights active section", () => {
    render(
      <MemoryRouter initialEntries={["/?tab=system-design"]}>
        <AuthProvider>
          <ThemeProvider>
            <Navbar />
          </ThemeProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const problemsLink = screen.getByRole("link", { name: "Problems" });
    const sdLink = screen.getByRole("link", { name: "System Design" });
    expect(problemsLink).toHaveAttribute("href", "/");
    expect(sdLink).toHaveAttribute("href", "/?tab=system-design");
    expect(sdLink).toHaveClass("nav-link--active");
    expect(problemsLink).not.toHaveClass("nav-link--active");
  });

  it("hides Problems when VITE_ENABLE_DSA is false and shows Admin link only for staff", async () => {
    vi.stubEnv("VITE_ENABLE_DSA", "false");
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "admin@example.com");
    vi.mocked(api.getMe).mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      theme: "dark",
      is_premium: true,
      premium_until: null,
      is_staff: true,
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AuthProvider>
          <ThemeProvider>
            <Navbar />
          </ThemeProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("link", { name: "Problems" })).not.toBeInTheDocument();
    const sdLink = screen.getByRole("link", { name: "System Design" });
    expect(sdLink).toHaveAttribute("href", "/");
    expect(sdLink).toHaveClass("nav-link--active");

    const adminLink = await screen.findByRole("link", { name: "Admin" });
    expect(adminLink).toHaveAttribute("href", "/manage/users");
  });
});
