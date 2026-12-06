import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, tokenStorage } from "../api/client";

interface AuthUser {
  email: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readInitialUser(): AuthUser | null {
  const access = tokenStorage.getAccess();
  const refresh = tokenStorage.getRefresh();
  const email = tokenStorage.getEmail();
  if ((access || refresh) && email) {
    return { email };
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(readInitialUser);

  useEffect(() => {
    const handleExpired = () => {
      setUser(null);
    };
    window.addEventListener("algostar:auth-expired", handleExpired);
    return () => window.removeEventListener("algostar:auth-expired", handleExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const normalized = email.trim().toLowerCase();
    const tokens = await api.login(normalized, password);
    tokenStorage.setSession(tokens, normalized);
    setUser({ email: normalized });
  }, []);

  const register = useCallback(
    async (email: string, password: string) => {
      const normalized = email.trim().toLowerCase();
      await api.register(normalized, password);
      await login(normalized, password);
    },
    [login],
  );

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
    }),
    [user, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
