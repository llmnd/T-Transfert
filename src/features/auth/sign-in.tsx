"use client";

import {
  internationalPhoneNumber,
  phoneCountryDetails,
  readSession,
  requestErrorMessage,
  responseMessage,
  type CountryCode,
  type SessionResponse,
} from "@/features/workspace/core";
import { FeedbackNotificationView } from "@/features/workspace/ui";
import { useFeedbackNotification, useOnlineStatus } from "@/features/workspace/hooks";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowLeftRight, Eye, EyeOff } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { type Locale } from "@/lib/types";
import styles from "@/features/workspace/styles";
import { createLocalPreferenceStore } from "@/features/auth/local-preference-store";

const COUNTRY_KEY = "tt-phone-country";
const countryStore = createLocalPreferenceStore<CountryCode>(
  COUNTRY_KEY,
  "SN",
  (value): value is CountryCode => value === "TD" || value === "SN",
);

function Brand({ locale }: { locale: Locale }) {
  return (
    <div className={styles.authStoryBrand}>
      <span className={styles.authStoryMark}>T</span>
      <span>
        <strong>T Transfert</strong>
        <small>{locale === "fr" ? "L’argent, en mouvement." : "Money in motion."}</small>
      </span>
    </div>
  );
}

function RouteLine({ locale }: { locale: Locale }) {
  return (
    <div
      aria-label={locale === "fr" ? "Tchad et Sénégal" : "Chad and Senegal"}
      className={styles.authStoryRoute}
    >
      <span>
        <i aria-hidden="true" className={`${styles.authStoryFlag} ${styles.chadFlag}`} />
        N’Djamena
      </span>
      <ArrowLeftRight aria-hidden="true" size={16} />
      <span>
        <i aria-hidden="true" className={`${styles.authStoryFlag} ${styles.senegalFlag}`} />
        Dakar
      </span>
    </div>
  );
}

export function SignIn({
  locale,
  serviceError,
  onSignedIn,
}: {
  locale: Locale;
  serviceError: string;
  onSignedIn: (session: SessionResponse) => void;
}) {
  const fr = locale === "fr";
  const online = useOnlineStatus();
  const [phone, setPhone] = useState("");
  const phoneCountry = useSyncExternalStore(
    countryStore.subscribe,
    countryStore.getSnapshot,
    countryStore.getServerSnapshot,
  );
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { notification, dismiss } = useFeedbackNotification(serviceError, "");

  function changeCountry(value: string) {
    const next: CountryCode = value === "TD" ? "TD" : "SN";
    countryStore.set(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const response = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: internationalPhoneNumber(phone, phoneCountry),
          password,
        }),
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 422) {
          throw new Error(
            fr
              ? "Téléphone ou mot de passe incorrect."
              : "Phone number or password is incorrect.",
          );
        }
        const payload: unknown = await response.json();
        throw new Error(responseMessage(payload, "Connexion impossible."));
      }
      onSignedIn(await readSession(response));
    } catch (submitError: unknown) {
      setError(requestErrorMessage(submitError, "Connexion impossible.", locale));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.authPage}>
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      {!online ? (
        <div className={styles.offlineBanner} role="status">
          {fr
            ? "Vous êtes hors ligne. La connexion nécessite un accès réseau."
            : "You are offline. Signing in requires a network connection."}
        </div>
      ) : null}

      <section
        aria-label={fr ? "À propos de T Transfert" : "About T Transfert"}
        className={styles.authStory}
      >
        <Brand locale={locale} />
        <div className={styles.authStoryCopy}>
          <h2>
            {fr
              ? "L’argent circule. Les liens restent."
              : "Money moves. Connections stay close."}
          </h2>
          <p className={styles.authStoryIntro}>
            {fr
              ? "Transferts entre le Tchad et le Sénégal, suivis de bout en bout."
              : "Transfers between Chad and Senegal, tracked end to end."}
          </p>
        </div>
        <RouteLine locale={locale} />
      </section>

      <div className={styles.authLoginColumn}>
        <section className={styles.authCard}>
          <div className={styles.authMobileBrand}>
            <Brand locale={locale} />
          </div>

          <h1>{fr ? "Bon retour." : "Welcome back."}</h1>
          <p className={styles.intro}>
            {fr
              ? "Connectez-vous avec votre numéro de téléphone."
              : "Sign in with your phone number."}
          </p>

          <form className={styles.form} onSubmit={submit}>
            <label>
              {fr ? "Téléphone" : "Phone"}
              <span className={styles.phoneEntry}>
                <span className={styles.phoneCountryPicker}>
                  <span
                    aria-hidden="true"
                    className={`${styles.phoneFlag} ${
                      phoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag
                    }`}
                  />
                  <select
                    aria-label={fr ? "Pays et indicatif" : "Country calling code"}
                    onChange={(event) => changeCountry(event.target.value)}
                    value={phoneCountry}
                  >
                    <option value="TD">+235 Tchad</option>
                    <option value="SN">+221 Sénégal</option>
                  </select>
                </span>
                <input
                  autoComplete="tel-national"
                  inputMode="tel"
                  maxLength={32}
                  name="phone"
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={phoneCountryDetails[phoneCountry].placeholder}
                  required
                  value={phone}
                />
              </span>
            </label>

            <label>
              {fr ? "Mot de passe" : "Password"}
              <span className={styles.passwordInput}>
                <input
                  autoComplete="current-password"
                  maxLength={128}
                  name="password"
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                />
                <button
                  aria-label={
                    fr
                      ? showPassword
                        ? "Masquer le mot de passe"
                        : "Afficher le mot de passe"
                      : showPassword
                        ? "Hide password"
                        : "Show password"
                  }
                  aria-pressed={showPassword}
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((visible) => !visible)}
                  type="button"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            {error ? (
              <p className={styles.authError} role="alert">
                {error}
              </p>
            ) : null}

            <button className={styles.primaryButton} disabled={submitting} type="submit">
              {submitting
                ? fr
                  ? "Connexion…"
                  : "Signing in…"
                : fr
                  ? "Se connecter"
                  : "Sign in"}
            </button>
          </form>

          <p className={styles.signupNotice}>
            {fr
              ? "Pas encore de compte ? L’inscription est fermée : contactez un administrateur."
              : "No account yet? Registration is closed: contact an administrator."}
          </p>
        </section>
      </div>
    </main>
  );
}