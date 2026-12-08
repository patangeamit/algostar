import { useCallback, useState, type FormEvent } from "react";
import { AlertCircle, Code2, Loader2 } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { useAuth } from "../context/AuthContext";
import { getGoogleClientId, isDsaEnabled } from "../utils/features";

interface AuthPageProps {
  mode: "login" | "register";
}

export function AuthPage({ mode }: AuthPageProps) {
  const { isAuthenticated, login, loginWithGoogle, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const dsaEnabled = isDsaEnabled();
  const googleConfigured = Boolean(getGoogleClientId());

  const from =
    (location.state as { from?: string } | null)?.from || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleCredential = useCallback(
    async (idToken: string) => {
      setError(null);
      setSubmitting(true);
      try {
        await loginWithGoogle(idToken);
        navigate(from, { replace: true });
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.message);
        } else {
          setError("Unable to complete Google sign-in.");
        }
      } finally {
        setSubmitting(false);
      }
    },
    [from, loginWithGoogle, navigate],
  );

  if (isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  const isRegister = mode === "register";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isRegister && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register(email, password);
      } else {
        await login(email, password);
      }
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach authentication service.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-card__header">
          <div className="brand" style={{ marginBottom: 4 }}>
            <span className="brand__logo">
              <Code2 size={17} strokeWidth={2.4} />
            </span>
            <span>AlgoStar</span>
          </div>
          <h1 className="auth-card__title">
            {isRegister ? "Create your account" : "Sign in to AlgoStar"}
          </h1>
          <p className="auth-card__subtitle">
            {isRegister
              ? dsaEnabled
                ? "Register with your email to submit code and track progress."
                : "Create an account to read System Design walkthroughs and architecture guides."
              : dsaEnabled
                ? "Sign in with your email and password to solve & submit problems."
                : "Sign in to explore System Design walkthroughs and architecture guides."}
          </p>
        </div>

        {error && (
          <div className="alert alert--danger" role="alert">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {googleConfigured && (
          <>
            <GoogleSignInButton
              mode={mode}
              disabled={submitting}
              onCredential={(idToken) => void handleGoogleCredential(idToken)}
            />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                color: "var(--text-muted)",
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              <span style={{ flex: 1, height: 1, background: "var(--border-subtle)" }} />
              <span>or</span>
              <span style={{ flex: 1, height: 1, background: "var(--border-subtle)" }} />
            </div>
          </>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field__label">Email</span>
            <input
              type="email"
              className="input"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field__label">Password</span>
            <input
              type="password"
              className="input"
              required
              autoComplete={isRegister ? "new-password" : "current-password"}
              placeholder={isRegister ? "At least 8 characters" : "Enter your password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {isRegister && (
            <label className="field">
              <span className="field__label">Confirm Password</span>
              <input
                type="password"
                className="input"
                required
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
          )}

          <button
            type="submit"
            className="btn btn--primary"
            disabled={submitting}
            style={{ width: "100%", marginTop: 4 }}
          >
            {submitting && <Loader2 size={15} className="spin" />}
            {isRegister ? "Create Account" : "Sign In"}
          </button>
        </form>

        <div
          style={{
            borderTop: "1px solid var(--border-subtle)",
            paddingTop: 16,
            textAlign: "center",
            color: "var(--text-secondary)",
            fontSize: 13,
          }}
        >
          {isRegister ? (
            <>
              Already have an account?{" "}
              <Link
                to="/login"
                state={{ from }}
                style={{ color: "var(--accent)", fontWeight: 600 }}
              >
                Sign In
              </Link>
            </>
          ) : (
            <>
              Don&apos;t have an account?{" "}
              <Link
                to="/register"
                state={{ from }}
                style={{ color: "var(--accent)", fontWeight: 600 }}
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
