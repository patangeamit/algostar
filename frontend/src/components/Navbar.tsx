import { Code2, Crown, LogOut, Moon, Shield, Sun, User } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { isDsaEnabled } from "../utils/features";

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const dsaEnabled = isDsaEnabled();

  const handleLogout = () => {
    logout();
    if (location.pathname === "/login" || location.pathname === "/register") {
      navigate("/");
    }
  };

  const isAdminUsers = location.pathname.startsWith("/manage/users");
  const isSystemDesign = !dsaEnabled
    ? location.pathname === "/" || location.pathname.startsWith("/system-design")
    : location.pathname.startsWith("/system-design") ||
      new URLSearchParams(location.search).get("tab") === "system-design";
  const isProblems =
    dsaEnabled &&
    ((location.pathname === "/" && !isSystemDesign) ||
      location.pathname.startsWith("/problems"));

  return (
    <header className="navbar">
      <div className="navbar__left">
        <Link to="/" className="brand">
          <span className="brand__logo">
            <Code2 size={17} strokeWidth={2.4} />
          </span>
          <span>AlgoStar</span>
        </Link>

        <nav className="nav-links" aria-label="Main navigation">
          {dsaEnabled && (
            <Link
              to="/"
              className={`nav-link ${isProblems ? "nav-link--active" : ""}`}
            >
              Problems
            </Link>
          )}
          <Link
            to={dsaEnabled ? "/?tab=system-design" : "/"}
            className={`nav-link ${isSystemDesign ? "nav-link--active" : ""}`}
          >
            System Design
          </Link>
        </nav>
      </div>

      <div className="navbar__right">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => void toggleTheme()}
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        {isAuthenticated && user ? (
          <>
            {user.isStaff && (
              <Link
                to="/manage/users"
                className={`nav-link ${isAdminUsers ? "nav-link--active" : ""}`}
                title="Manage Pro Access"
              >
                <Shield size={13} style={{ marginRight: 5 }} />
                Admin
              </Link>
            )}
            <div className="user-pill" title={user.email}>
              <User size={14} />
              <span className="user-pill__email">{user.email}</span>
              {user.isPremium && (
                <span className="pro-pill">
                  <Crown size={11} />
                  Pro
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleLogout}
            >
              <LogOut size={14} />
              Sign Out
            </button>
          </>
        ) : (
          <>
            <Link
              to="/login"
              state={{ from: location.pathname + location.search }}
              className="btn btn--ghost btn--sm"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              state={{ from: location.pathname + location.search }}
              className="btn btn--primary btn--sm"
            >
              Register
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
