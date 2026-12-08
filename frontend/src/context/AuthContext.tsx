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
  isPremium?: boolean;
  premiumUntil?: string | null;
  isStaff?: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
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

  const isAuthenticated = Boolean(user);

  const refreshProfile = useCallback(async () => {
    if (!tokenStorage.getAccess() && !tokenStorage.getRefresh()) {
      return;
    }
    try {
      const profile = await api.getMe();
      setUser((prev) =>
        prev
          ? {
              ...prev,
              email: profile.email,
              isPremium: profile.is_premium,
              premiumUntil: profile.premium_until,
              isStaff: profile.is_staff,
            }
          : {
              email: profile.email,
              isPremium: profile.is_premium,
              premiumUntil: profile.premium_until,
              isStaff: profile.is_staff,
            },
      );
    } catch {
      // Keep local auth session if profile fetch fails
    }
  }, []);

  useEffect(() => {
    const handleExpired = () => {
      setUser(null);
    };
    window.addEventListener("algostar:auth-expired", handleExpired);
    return () => window.removeEventListener("algostar:auth-expired", handleExpired);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    void refreshProfile();
  }, [isAuthenticated, refreshProfile]);

  const login = useCallback(async (email: string, password: string) => {
    const normalized = email.trim().toLowerCase();
    const tokens = await api.login(normalized, password);
    tokenStorage.setSession(tokens, normalized);
    setUser({ email: normalized });
  }, []);

  const loginWithGoogle = useCallback(async (idToken: string) => {
    const res = await api.googleLogin(idToken);
    const normalized = res.email.trim().toLowerCase();
    tokenStorage.setSession(
      { access: res.access, refresh: res.refresh },
      normalized,
    );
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
      isAuthenticated,
      login,
      loginWithGoogle,
      register,
      logout,
      refreshProfile,
    }),
    [user, isAuthenticated, login, loginWithGoogle, register, logout, refreshProfile],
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
