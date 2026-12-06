import { Code2, LogOut, Moon, Sun, User } from "lucide-react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    if (location.pathname === "/login" || location.pathname === "/register") {
      navigate("/");
    }
  };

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
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `nav-link ${isActive ? "nav-link--active" : ""}`
            }
          >
            Problems
          </NavLink>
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
            <div className="user-pill" title={user.email}>
              <User size={14} />
              <span className="user-pill__email">{user.email}</span>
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
