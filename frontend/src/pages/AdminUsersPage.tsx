import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Crown, Loader2, Search, Shield } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { AdminUserSummary } from "../types/api";

export function AdminUsersPage() {
  const { user, refreshProfile } = useAuth();
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatingEmail, setUpdatingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async (query?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listAdminUsers(query);
      setUsers(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load user accounts.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.isStaff === false) {
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void loadUsers(search);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadUsers, search, user?.isStaff]);

  const handleSetPremium = async (
    targetEmail: string,
    isPremium: boolean,
    days?: number,
  ) => {
    setUpdatingEmail(targetEmail);
    setError(null);
    try {
      const updated = await api.setAdminUserPremium({
        email: targetEmail,
        is_premium: isPremium,
        ...(days !== undefined ? { days } : {}),
      });
      setUsers((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      if (user?.email.toLowerCase() === updated.email.toLowerCase()) {
        await refreshProfile();
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update Pro access.",
      );
    } finally {
      setUpdatingEmail(null);
    }
  };

  if (user?.isStaff === false) {
    return (
      <main className="page-shell">
        <div className="alert alert--danger" role="alert">
          <AlertCircle size={16} />
          <span>Admin permissions are required to manage user Pro access.</span>
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <section className="home-hero">
        <div>
          <h1 className="home-hero__title">Admin · Pro Access</h1>
          <p className="home-hero__subtitle">
            Grant or revoke AlgoStar Pro entitlements for registered users.
          </p>
        </div>
      </section>

      <section className="filter-bar" aria-label="Search users">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-wrap__icon" />
          <input
            type="search"
            className="input input--with-icon"
            placeholder="Filter by email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter users by email"
          />
        </div>
      </section>

      {error && (
        <div className="alert alert--danger" role="alert" style={{ marginBottom: 14 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <section className="table-card">
        {loading ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading users...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="empty-state">
            <span>No matching users found.</span>
          </div>
        ) : (
          <table className="problems-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Pro Access</th>
                <th>Expires</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((row) => {
                const busy = updatingEmail === row.email;
                return (
                  <tr key={row.id}>
                    <td>{row.email}</td>
                    <td>
                      {row.is_staff ? (
                        <span className="badge badge--pending">
                          <Shield size={11} />
                          Admin
                        </span>
                      ) : (
                        <span style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
                          Member
                        </span>
                      )}
                    </td>
                    <td>
                      {row.is_premium ? (
                        <span className="badge badge--warning">
                          <Crown size={11} />
                          Pro
                        </span>
                      ) : (
                        <span className="badge badge--success">Free</span>
                      )}
                    </td>
                    <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
                      {row.is_staff
                        ? "Always (Staff)"
                        : row.premium_until
                          ? new Date(row.premium_until).toLocaleDateString()
                          : row.is_premium
                            ? "Lifetime"
                            : "—"}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {!row.is_staff && (
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={busy}
                            onClick={() => void handleSetPremium(row.email, true, 30)}
                          >
                            Grant 30d
                          </button>
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            disabled={busy}
                            onClick={() => void handleSetPremium(row.email, true)}
                          >
                            Grant Lifetime
                          </button>
                          {row.is_premium && (
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              disabled={busy}
                              onClick={() => void handleSetPremium(row.email, false)}
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
