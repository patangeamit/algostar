import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, tokenStorage } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { AdminUsersPage } from "./AdminUsersPage";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      getMe: vi.fn(),
      listAdminUsers: vi.fn(),
      setAdminUserPremium: vi.fn(),
    },
  };
});

describe("AdminUsersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.clear();
  });

  it("blocks non-staff members cleanly", async () => {
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "reader@example.com");
    vi.mocked(api.getMe).mockResolvedValue({
      id: 2,
      email: "reader@example.com",
      theme: "dark",
      is_premium: false,
      premium_until: null,
      is_staff: false,
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminUsersPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/admin permissions are required/i),
    ).toBeInTheDocument();
    expect(api.listAdminUsers).not.toHaveBeenCalled();
  });

  it("lets authenticated admins filter users and grant or revoke Pro", async () => {
    const user = userEvent.setup();
    tokenStorage.setSession({ access: "tok", refresh: "ref" }, "admin@example.com");
    vi.mocked(api.getMe).mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      theme: "dark",
      is_premium: true,
      premium_until: null,
      is_staff: true,
    });
    vi.mocked(api.listAdminUsers).mockResolvedValue([
      {
        id: 2,
        email: "alice@example.com",
        is_premium: false,
        premium_until: null,
        is_staff: false,
        is_active: true,
        date_joined: "2026-12-07T00:00:00Z",
      },
    ]);
    vi.mocked(api.setAdminUserPremium)
      .mockResolvedValueOnce({
        id: 2,
        email: "alice@example.com",
        is_premium: true,
        premium_until: null,
        is_staff: false,
        is_active: true,
        date_joined: "2026-12-07T00:00:00Z",
      })
      .mockResolvedValueOnce({
        id: 2,
        email: "alice@example.com",
        is_premium: false,
        premium_until: null,
        is_staff: false,
        is_active: true,
        date_joined: "2026-12-07T00:00:00Z",
      });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminUsersPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("alice@example.com")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Grant Lifetime" }));
    await waitFor(() => {
      expect(api.setAdminUserPremium).toHaveBeenCalledWith({
        email: "alice@example.com",
        is_premium: true,
      });
    });
    expect(await screen.findByText("Lifetime")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => {
      expect(api.setAdminUserPremium).toHaveBeenCalledWith({
        email: "alice@example.com",
        is_premium: false,
      });
    });
  });
});
