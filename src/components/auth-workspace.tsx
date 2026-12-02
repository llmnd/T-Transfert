"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Building2, Eye, EyeOff, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Locale } from "@/lib/types";
import styles from "@/styles/auth-workspace.module.css";

type UserRole = "admin" | "agent" | "client";
type WorkspaceUser = {
  id: string;
  full_name: string;
  phone: string;
  role: UserRole;
};
type SessionResponse = {
  user: WorkspaceUser;
  csrf_token: string;
};
type WorkspacePage = "overview" | "accounts" | "operations" | "payouts" | "transfers";

interface AuthWorkspaceProps {
  initialLocale: Locale;
}

function responseMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "object" && payload !== null && "detail" in payload) {
    const detail = payload.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => typeof item === "object" && item !== null && "msg" in item ? item.msg : "")
        .filter((message): message is string => typeof message === "string" && message.length > 0)
        .join(" ");
    }
  }
  return fallback;
}

async function readSession(response: Response): Promise<SessionResponse> {
  const payload: unknown = await response.json();
  if (typeof payload !== "object" || payload === null || !("user" in payload) || !("csrf_token" in payload)) {
    throw new Error("Réponse de session invalide.");
  }
  const user = payload.user;
  const csrfToken = payload.csrf_token;
  if (
    typeof user !== "object"
    || user === null
    || !("id" in user)
    || typeof user.id !== "string"
    || !("full_name" in user)
    || typeof user.full_name !== "string"
    || !("phone" in user)
    || typeof user.phone !== "string"
    || !("role" in user)
    || (user.role !== "admin" && user.role !== "agent" && user.role !== "client")
    || typeof csrfToken !== "string"
  ) {
    throw new Error("Réponse de session invalide.");
  }
  return {
    user: {
      id: user.id,
      full_name: user.full_name,
      phone: user.phone,
      role: user.role,
    },
    csrf_token: csrfToken,
  };
}

export function AuthWorkspace({ initialLocale }: AuthWorkspaceProps) {
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [serviceError, setServiceError] = useState("");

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
          setServiceError(error instanceof Error ? error.message : "Le backend est injoignable.");
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (checkingSession) {
    return <main className={styles.fullScreenMessage}>Vérification de votre session…</main>;
  }

  if (!user) {
    return (
      <SignIn
        locale={initialLocale}
        serviceError={serviceError}
        onSignedIn={(session) => {
          setUser(session.user);
          setCsrfToken(session.csrf_token);
          setServiceError("");
        }}
      />
    );
  }

  return (
    <SecureWorkspace
      user={user}
      csrfToken={csrfToken}
      onSignedOut={() => {
        setUser(null);
        setCsrfToken("");
      }}
    />
  );
}

function SignIn({
  locale,
  serviceError,
  onSignedIn,
}: {
  locale: Locale;
  serviceError: string;
  onSignedIn: (session: SessionResponse) => void;
}) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const response = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 422) {
          throw new Error(locale === "fr"
            ? "Téléphone ou mot de passe incorrect."
            : "Phone number or password is incorrect.");
        }
        const payload: unknown = await response.json();
        throw new Error(responseMessage(payload, "Connexion impossible."));
      }
      onSignedIn(await readSession(response));
    } catch (submitError: unknown) {
      setError(submitError instanceof Error ? submitError.message : "Connexion impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.authPage}>
      <section className={styles.authCard}>
        <div className={styles.brandMark}><Building2 size={21} /></div>
        <p className={styles.eyebrow}>T TRANSFERT · ESPACE SÉCURISÉ</p>
        <h1>{locale === "fr" ? "Connectez-vous à votre espace." : "Sign in to your account."}</h1>
        <p className={styles.intro}>Utilisez le numéro de téléphone associé à votre compte.</p>
        {serviceError ? <p className={styles.alert} role="alert">{serviceError}</p> : null}
        {error ? <p className={styles.alert} role="alert">{error}</p> : null}
        <form className={styles.form} onSubmit={submit}>
          <label>
            Téléphone au format international
            <input
              autoComplete="tel"
              inputMode="tel"
              maxLength={32}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+221 77 000 00 00"
              required
              value={phone}
            />
          </label>
          <label>
            Mot de passe
            <span className={styles.passwordInput}>
              <input
                autoComplete="current-password"
                maxLength={128}
                onChange={(event) => setPassword(event.target.value)}
                required
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <button
                aria-label={locale === "fr"
                  ? showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"
                  : showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className={styles.passwordToggle}
                onClick={() => setShowPassword((visible) => !visible)}
                type="button"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <button className={styles.primaryButton} disabled={submitting} type="submit">
            {submitting ? "Connexion…" : "Se connecter"} <ArrowRight size={17} />
          </button>
        </form>
        <div className={styles.signupNotice}>
          <ShieldCheck size={17} />
          <p>L’inscription publique client reste fermée en attendant les SMS. Un administrateur peut créer un compte client de test.</p>
        </div>
        <p className={styles.securityNote}>Un compte client créé manuellement n’a pas de vérification SMS.</p>
      </section>
    </main>
  );
}

function SecureWorkspace({
  user,
  csrfToken,
  onSignedOut,
}: {
  user: WorkspaceUser;
  csrfToken: string;
  onSignedOut: () => void;
}) {
  const isAdmin = user.role === "admin";
  const [page, setPage] = useState<WorkspacePage>(isAdmin ? "accounts" : "overview");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const navigation: { id: WorkspacePage; label: string }[] = user.role === "admin"
    ? [{ id: "accounts", label: "Comptes" }]
    : user.role === "agent"
      ? [
          { id: "operations", label: "Opérations" },
          { id: "payouts", label: "Paiements" },
        ]
      : [
          { id: "overview", label: "Mon espace" },
          { id: "transfers", label: "Mes transferts" },
        ];

  async function signOut() {
    setError("");
    try {
      const response = await apiFetch("/api/auth/logout", {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (!response.ok) {
        const payload: unknown = await response.json();
        throw new Error(responseMessage(payload, "La déconnexion a échoué."));
      }
      onSignedOut();
    } catch (signOutError: unknown) {
      setError(signOutError instanceof Error ? signOutError.message : "La déconnexion a échoué.");
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const body = {
      full_name: String(formData.get("full_name") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      password: String(formData.get("password") ?? ""),
      role: String(formData.get("role") ?? ""),
    };

    try {
      const response = await apiFetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(responseMessage(payload, "Création du compte impossible."));
      setNotice("Le compte a été créé. Communiquez ses identifiants à la personne de manière sécurisée.");
      form.reset();
    } catch (createError: unknown) {
      setError(createError instanceof Error ? createError.message : "Création du compte impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  const pageTitle = navigation.find((item) => item.id === page)?.label ?? "Mon espace";

  return (
    <main className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}><Building2 size={21} /><strong>T TRANSFERT</strong></div>
        <p className={styles.sectionLabel}>ESPACE {user.role.toUpperCase()}</p>
        <nav aria-label="Navigation de l’espace">
          {navigation.map((item) => (
            <button
              aria-current={page === item.id ? "page" : undefined}
              className={page === item.id ? styles.navActive : ""}
              key={item.id}
              onClick={() => { setPage(item.id); setNotice(""); setError(""); }}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className={styles.userCard}>
          <span className={styles.avatar}><UserRound size={17} /></span>
          <span><strong>{user.full_name}</strong><small>{user.phone}</small></span>
        </div>
        <button className={styles.signOutButton} onClick={() => void signOut()} type="button">
          <LogOut size={16} /> Déconnexion
        </button>
      </aside>
      <section className={styles.main}>
        <header className={styles.header}>
          <div><p className={styles.eyebrow}>VOTRE ESPACE</p><h1>{pageTitle}</h1></div>
          <span className={styles.roleBadge}>{user.role}</span>
        </header>
        {error ? <p className={styles.alert} role="alert">{error}</p> : null}
        {notice ? <p className={styles.success} role="status">{notice}</p> : null}
        {page === "accounts" && isAdmin ? (
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <h2>Créer un compte</h2>
              <p>Vous pouvez créer un compte client pour les tests sans OTP SMS. L’inscription publique reste désactivée; ce compte n’aura pas de numéro vérifié.</p>
            </div>
            <form className={styles.form} onSubmit={(event) => void createAccount(event)}>
              <label>Nom complet<input autoComplete="name" maxLength={200} minLength={2} name="full_name" required /></label>
              <label>Téléphone international<input autoComplete="tel" maxLength={32} name="phone" placeholder="+221 77 000 00 00" required /></label>
              <label>Rôle
                <select defaultValue="agent" name="role">
                  <option value="agent">Agent</option>
                  <option value="admin">Administrateur</option>
                  <option value="client">Client</option>
                </select>
              </label>
              <label>Mot de passe temporaire (12 caractères minimum)
                <input autoComplete="new-password" maxLength={128} minLength={12} name="password" required type="password" />
              </label>
              <button className={styles.primaryButton} disabled={submitting} type="submit">
                {submitting ? "Création…" : "Créer le compte"} <ArrowRight size={17} />
              </button>
            </form>
          </section>
        ) : (
          <section className={styles.emptyPanel}>
            <div className={styles.emptyIcon}><ShieldCheck size={24} /></div>
            <h2>{emptyTitle(user.role, page)}</h2>
            <p>{emptyDescription(user.role, page)}</p>
          </section>
        )}
      </section>
    </main>
  );
}

function emptyTitle(role: UserRole, page: WorkspacePage): string {
  if (role === "client" && page === "transfers") return "Aucun transfert chargé";
  if (role === "agent" && page === "payouts") return "Aucun paiement chargé";
  if (role === "agent") return "Aucune opération chargée";
  if (role === "client") return "Bienvenue dans votre espace";
  return "Espace sécurisé";
}

function emptyDescription(role: UserRole, page: WorkspacePage): string {
  if (role === "client") {
    return page === "transfers"
      ? "L’historique affichera uniquement les transferts associés à votre compte une fois les routes métier connectées."
      : "Vos informations de compte sont sécurisées. Les données de transfert apparaîtront lorsqu’elles seront reliées au backend.";
  }
  if (page === "payouts") {
    return "Les paiements apparaîtront ici lorsqu’ils seront chargés depuis les opérations autorisées pour votre point de vente.";
  }
  return "Les opérations réelles seront affichées ici après la connexion des routes métier. Aucune donnée de démonstration n’est utilisée.";
}
