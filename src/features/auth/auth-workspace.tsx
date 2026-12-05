"use client";

import {
  readSession,
  requestErrorMessage,
  type AuthWorkspaceProps,
  type Theme,
  type WorkspaceUser,
} from "@/features/workspace/core";
import { ThemeToggle } from "@/features/workspace/ui";
import { SignIn } from "@/features/auth/sign-in";
import { createLocalPreferenceStore } from "@/features/auth/local-preference-store";
import { SecureWorkspace } from "@/features/workspace/secure-workspace";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import styles from "@/features/workspace/styles";

const THEME_KEY = "tt-theme";
const themeStore = createLocalPreferenceStore<Theme>(
  THEME_KEY,
  "dark",
  (value): value is Theme => value === "light" || value === "dark",
);

function Shell({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <div className={styles.appShell} data-theme={theme}>
      {children}
    </div>
  );
}

export function AuthWorkspace({ initialLocale }: AuthWorkspaceProps) {
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [serviceError, setServiceError] = useState("");
  const theme = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.getSnapshot,
    themeStore.getServerSnapshot,
  );

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    themeStore.set(next);
  }, [theme]);

  useEffect(() => {
    let active = true;
    apiFetch("/api/auth/me")
      .then(async (response) => {
        if (response.status === 401) return;
        if (!response.ok) {
          throw new Error(`Vérification de session impossible (${response.status}).`);
        }
        const session = await readSession(response);
        if (active) {
          setUser(session.user);
          setCsrfToken(session.csrf_token);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setServiceError(requestErrorMessage(error, "Connexion impossible.", initialLocale));
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [initialLocale]);

  if (checkingSession) {
    return (
      <Shell theme={theme}>
        <ThemeToggle locale={initialLocale} onToggle={toggleTheme} theme={theme} />
        <main aria-live="polite" className={styles.fullScreenMessage} role="status">
          <span aria-hidden="true" className={styles.authLoadingMark}>
            T
          </span>
          <span>
            {initialLocale === "fr"
              ? "Vérification de votre session…"
              : "Checking your session…"}
          </span>
        </main>
      </Shell>
    );
  }

  if (!user) {
    return (
      <Shell theme={theme}>
        <ThemeToggle locale={initialLocale} onToggle={toggleTheme} theme={theme} />
        <SignIn
          locale={initialLocale}
          onSignedIn={(session) => {
            setUser(session.user);
            setCsrfToken(session.csrf_token);
            setServiceError("");
          }}
          serviceError={serviceError}
        />
      </Shell>
    );
  }

  return (
    <Shell theme={theme}>
      <SecureWorkspace
        csrfToken={csrfToken}
        initialLocale={initialLocale}
        onCsrfTokenUpdated={setCsrfToken}
        onSignedOut={() => {
          setUser(null);
          setCsrfToken("");
        }}
        onToggleTheme={toggleTheme}
        onUserUpdated={setUser}
        theme={theme}
        user={user}
      />
    </Shell>
  );
}