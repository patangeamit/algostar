import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { AuthPage } from "../pages/AuthPage";
import { api, ApiError, tokenStorage } from "../api/client";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      login: vi.fn(),
      googleLogin: vi.fn(),
      register: vi.fn(),
    },
  };
});

function renderAuthRoute(initialEntry: string | { pathname: string; state?: unknown }) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/problems/two-sum" element={<div>Problem Workspace</div>} />
          <Route path="/" element={<div>Home Page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("AuthPage actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
  });

  it("logs in, stores tokens, and redirects back to the originating route", async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockResolvedValue({
      access: "access-token",
      refresh: "refresh-token",
    });

    renderAuthRoute({
      pathname: "/login",
      state: { from: "/problems/two-sum" },
    });

    await user.type(screen.getByLabelText(/email/i), "  Learner@Example.com ");
    await user.type(screen.getByLabelText(/password/i), "strong-pass-123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText("Problem Workspace")).toBeInTheDocument();
    });

    expect(api.login).toHaveBeenCalledWith("learner@example.com", "strong-pass-123!");
    expect(tokenStorage.getAccess()).toBe("access-token");
    expect(tokenStorage.getRefresh()).toBe("refresh-token");
    expect(tokenStorage.getEmail()).toBe("learner@example.com");
  });

  it("shows API error message when login fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockRejectedValue(
      new ApiError("No active account found with the given credentials", 401, {}),
    );

    renderAuthRoute("/login");

    await user.type(screen.getByLabelText(/email/i), "bad@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByText(/no active account found with the given credentials/i),
    ).toBeInTheDocument();
  });

  it("validates matching passwords and auto-logs in after registration", async () => {
    const user = userEvent.setup();
    vi.mocked(api.register).mockResolvedValue({
      id: 1,
      email: "newuser@example.com",
    });
    vi.mocked(api.login).mockResolvedValue({
      access: "reg-access",
      refresh: "reg-refresh",
    });

    renderAuthRoute("/register");

    await user.type(screen.getByLabelText(/^email$/i), "NewUser@Example.com");
    await user.type(screen.getByLabelText(/^password$/i), "valid-strong-pass-349!");
    await user.type(screen.getByLabelText(/confirm password/i), "mismatch");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();

    const confirmInput = screen.getByLabelText(/confirm password/i);
    await user.clear(confirmInput);
    await user.type(confirmInput, "valid-strong-pass-349!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText("Home Page")).toBeInTheDocument();
    });

    expect(api.register).toHaveBeenCalledWith(
      "newuser@example.com",
      "valid-strong-pass-349!",
    );
    expect(api.login).toHaveBeenCalledWith(
      "newuser@example.com",
      "valid-strong-pass-349!",
    );
  });

  it("hides Google button when VITE_GOOGLE_CLIENT_ID is empty and signs in via Google when configured", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    renderAuthRoute("/login");
    expect(screen.queryByTestId("google-signin-container")).not.toBeInTheDocument();

    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com");
    const initialize = vi.fn();
    const renderButton = vi.fn();
    window.google = {
      accounts: {
        id: {
          initialize,
          renderButton,
        },
      },
    };
    vi.mocked(api.googleLogin).mockResolvedValue({
      access: "google-access",
      refresh: "google-refresh",
      email: "ada@gmail.com",
    });

    renderAuthRoute({
      pathname: "/login",
      state: { from: "/problems/two-sum" },
    });

    await waitFor(() => {
      expect(renderButton).toHaveBeenCalled();
    });
    expect(screen.getByTestId("google-signin-container")).toBeInTheDocument();

    const initArgs = initialize.mock.calls[0]?.[0] as {
      client_id: string;
      callback: (resp: { credential?: string }) => void;
    };
    initArgs.callback({ credential: "google-id-token-123" });

    await waitFor(() => {
      expect(screen.getByText("Problem Workspace")).toBeInTheDocument();
    });
    expect(api.googleLogin).toHaveBeenCalledWith("google-id-token-123");
    expect(tokenStorage.getAccess()).toBe("google-access");
    expect(tokenStorage.getEmail()).toBe("ada@gmail.com");
  });
});
