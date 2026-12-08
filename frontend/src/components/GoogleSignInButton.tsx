import { useEffect, useRef, useState } from "react";
import { useOptionalTheme } from "../context/ThemeContext";
import { getGoogleClientId } from "../utils/features";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdApi {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with";
      width?: number;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdApi;
      };
    };
  }
}

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
let gsiLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (!gsiLoadPromise) {
    gsiLoadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${GSI_SCRIPT_SRC}"]`,
      );
      if (existing) {
        if (window.google?.accounts?.id) {
          resolve();
          return;
        }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener(
          "error",
          () => {
            gsiLoadPromise = null;
            reject(new Error("Failed to load Google Sign-In."));
          },
          { once: true },
        );
        return;
      }

      const script = document.createElement("script");
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiLoadPromise = null;
        reject(new Error("Failed to load Google Sign-In."));
      };
      document.head.appendChild(script);
    });
  }
  return gsiLoadPromise;
}

interface GoogleSignInButtonProps {
  mode: "login" | "register";
  disabled?: boolean;
  onCredential: (idToken: string) => void;
}

export function GoogleSignInButton({
  mode,
  disabled = false,
  onCredential,
}: GoogleSignInButtonProps) {
  const clientId = getGoogleClientId();
  const theme = useOptionalTheme()?.theme ?? "dark";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled) return;
        const gsi = window.google?.accounts?.id;
        const target = containerRef.current;
        if (!gsi || !target) return;

        gsi.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) {
              onCredentialRef.current(response.credential);
            }
          },
        });

        target.innerHTML = "";
        gsi.renderButton(target, {
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          text: mode === "register" ? "signup_with" : "signin_with",
          width: Math.min(340, target.clientWidth || 340),
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, mode, theme]);

  if (!clientId || loadFailed) {
    return null;
  }

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        minHeight: 40,
        opacity: disabled ? 0.6 : 1,
        pointerEvents: disabled ? "none" : "auto",
      }}
      data-testid="google-signin-container"
    >
      <div ref={containerRef} style={{ width: "100%", display: "flex", justifyContent: "center" }} />
    </div>
  );
}
