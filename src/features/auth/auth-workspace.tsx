"use client";

import { readSession, requestErrorMessage, type AuthWorkspaceProps, type Theme, type WorkspaceUser } from "@/features/workspace/core";
import { ThemeToggle } from "@/features/workspace/ui";
import { SignIn } from "@/features/auth/sign-in";
import { SecureWorkspace } from "@/features/workspace/secure-workspace";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import styles from "@/features/workspace/styles";

export function AuthWorkspace({ initialLocale }: AuthWorkspaceProps) {
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [serviceError, setServiceError] = useState("");
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    let active = true;
    apiFetch("/api/auth/me")
      .then(async (response) => {
        if (response.status === 401) return;
        if (!response.ok) throw new Error(`Vérification de session impossible (${response.status}).`);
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
      <div className={styles.appShell} data-theme={theme}>
        <ThemeToggle locale={initialLocale} onToggle={() => setTheme((current) => current === "dark" ? "light" : "dark")} theme={theme} />
        <main className={styles.fullScreenMessage}>Vérification de votre session…</main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={styles.appShell} data-theme={theme}>
        <ThemeToggle locale={initialLocale} onToggle={() => setTheme((current) => current === "dark" ? "light" : "dark")} theme={theme} />
        <SignIn
          locale={initialLocale}
          serviceError={serviceError}
          onSignedIn={(session) => {
            setUser(session.user);
            setCsrfToken(session.csrf_token);
            setServiceError("");
          }}
        />
      </div>
    );
  }

  return (
    <div className={styles.appShell} data-theme={theme}>
      <SecureWorkspace
        user={user}
        csrfToken={csrfToken}
        initialLocale={initialLocale}
        onSignedOut={() => {
          setUser(null);
          setCsrfToken("");
        }}
        onToggleTheme={() => setTheme((current) => current === "dark" ? "light" : "dark")}
        theme={theme}
      />
    </div>
  );
}
