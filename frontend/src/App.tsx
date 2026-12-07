import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useMatch } from "react-router-dom";
import { Navbar } from "./components/Navbar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { SystemDesignProvider } from "./context/SystemDesignContext";
import { ThemeProvider } from "./context/ThemeContext";
import { AuthPage } from "./pages/AuthPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { HomePage } from "./pages/HomePage";
import { ProblemPage } from "./pages/ProblemPage";
import { SystemDesignPage } from "./pages/SystemDesignPage";
import { isDsaEnabled } from "./utils/features";

function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  return <>{children}</>;
}

function AppShell() {
  const dsaEnabled = isDsaEnabled();
  const isWorkspace = Boolean(useMatch("/problems/:slug")) && dsaEnabled;

  return (
    <div className={`app-shell ${isWorkspace ? "app-shell--workspace" : ""}`}>
      <Navbar />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route
          path="/problems/:slug"
          element={
            dsaEnabled ? (
              <RequireAuth>
                <ProblemPage />
              </RequireAuth>
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/system-design/:slug"
          element={
            <RequireAuth>
              <SystemDesignPage />
            </RequireAuth>
          }
        />
        <Route
          path="/manage/users"
          element={
            <RequireAuth>
              <AdminUsersPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <SystemDesignProvider>
            <AppShell />
          </SystemDesignProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
