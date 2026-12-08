import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "../api/client";
import { useAuth } from "./AuthContext";
import type { ThemeMode } from "../types/api";

const THEME_STORAGE_KEY = "algostar.theme";

interface ThemeContextValue {
  theme: ThemeMode;
  saving: boolean;
  setTheme: (next: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  return stored === "light" ? "light" : "dark";
}

function applyThemeToDom(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    let cancelled = false;
    api
      .getMe()
      .then((profile) => {
        if (cancelled) return;
        const serverTheme: ThemeMode = profile.theme === "light" ? "light" : "dark";
        setThemeState(serverTheme);
        applyThemeToDom(serverTheme);
      })
      .catch(() => {
        // Keep local theme if profile fetch fails
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const setTheme = useCallback(
    async (next: ThemeMode) => {
      setThemeState(next);
      applyThemeToDom(next);

      if (!isAuthenticated) {
        return;
      }

      setSaving(true);
      try {
        const updated = await api.updateTheme(next);
        const persisted: ThemeMode = updated.theme === "light" ? "light" : "dark";
        setThemeState(persisted);
        applyThemeToDom(persisted);
      } catch {
        // Keep optimistic UI theme locally if network fails
      } finally {
        setSaving(false);
      }
    },
    [isAuthenticated],
  );

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    await setTheme(next);
  }, [theme, setTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      saving,
      setTheme,
      toggleTheme,
    }),
    [theme, saving, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}

export function useOptionalTheme(): ThemeContextValue | null {
  return useContext(ThemeContext);
}
