"use client";

import { internationalPhoneNumber, phoneCountryDetails, readSession, requestErrorMessage, responseMessage, type CountryCode, type SessionResponse } from "@/features/workspace/core";
import { FeedbackNotificationView } from "@/features/workspace/ui";
import { useFeedbackNotification, useOnlineStatus } from "@/features/workspace/hooks";
import { useState, type FormEvent } from "react";
import { ArrowLeftRight, ArrowRight, Clock3, Eye, EyeOff, QrCode, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { type Locale } from "@/lib/types";
import styles from "@/features/workspace/styles";

export function SignIn({
  locale,
  serviceError,
  onSignedIn,
}: {
  locale: Locale;
  serviceError: string;
  onSignedIn: (session: SessionResponse) => void;
}) {
  const online = useOnlineStatus();
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("SN");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { notification, dismiss } = useFeedbackNotification(error || serviceError, "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const response = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: internationalPhoneNumber(phone, phoneCountry), password }),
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
          Vous êtes hors ligne. La connexion et les données nécessitent un accès réseau.
        </div>
      ) : null}
      <section className={styles.authStory} aria-label={locale === "fr" ? "À propos de T Transfert" : "About T Transfert"}>
        <div className={styles.authStoryTop}>
          <div className={styles.authStoryBrand}>
            <span className={styles.authStoryMark}>T</span>
            <span><strong>T TRANSFERT</strong><small>{locale === "fr" ? "L’argent, en mouvement." : "Money in motion."}</small></span>
          </div>
          <div className={styles.authStoryRegion}>
            <span className={`${styles.authStoryFlag} ${styles.chadFlag}`} aria-hidden="true" />
            <span>TD</span>
            <span className={styles.authStoryRegionDivider}>↔</span>
            <span className={`${styles.authStoryFlag} ${styles.senegalFlag}`} aria-hidden="true" />
            <span>SN</span>
          </div>
        </div>

        <div className={styles.authStoryCopy}>
          <p className={styles.authStoryEyebrow}>
            <span aria-hidden="true" />
            {locale === "fr" ? "TRANSFERTS ENTRE LE TCHAD ET LE SÉNÉGAL" : "TRANSFERS BETWEEN CHAD AND SENEGAL"}
          </p>
          <h2>
            {locale === "fr"
              ? "L’argent circule. Les liens restent."
              : "Money moves. Connections stay close."}
          </h2>
          <p className={styles.authStoryIntro}>
            {locale === "fr"
              ? "Les transferts sont enregistrés en agence. Suivez leur parcours et retrouvez vos reçus dans un espace unique."
              : "Transfers are recorded at an agency. Follow their progress and find your receipts in one secure place."}
          </p>

          <div className={styles.authRouteCard}>
            <div className={styles.authRouteLocation}>
              <span className={`${styles.authRouteFlag} ${styles.chadFlag}`} aria-hidden="true" />
              <span><small>{locale === "fr" ? "DÉPART" : "FROM"}</small><strong>Tchad</strong><em>N’Djamena</em></span>
            </div>
            <div className={styles.authRouteLine} aria-hidden="true">
              <span />
              <ArrowLeftRight size={17} />
              <span />
            </div>
            <div className={styles.authRouteLocation}>
              <span className={`${styles.authRouteFlag} ${styles.senegalFlag}`} aria-hidden="true" />
              <span><small>{locale === "fr" ? "DESTINATION" : "TO"}</small><strong>Sénégal</strong><em>Dakar</em></span>
            </div>
          </div>

          <div className={styles.authStoryFeatures}>
            <div><span><QrCode size={17} /></span><strong>{locale === "fr" ? "Retrait par QR" : "QR withdrawals"}</strong></div>
            <div><span><Clock3 size={17} /></span><strong>{locale === "fr" ? "Suivi du transfert" : "Transfer tracking"}</strong></div>
            <div><span><ShieldCheck size={17} /></span><strong>{locale === "fr" ? "Espace sécurisé" : "Secure account"}</strong></div>
          </div>
        </div>

        <p className={styles.authStoryFooter}>
          {locale === "fr" ? "Une expérience conçue pour rapprocher les familles." : "A service designed to bring families closer."}
        </p>
      </section>

      <div className={styles.authLoginColumn}>
        <section className={styles.authCard}>
          <div className={styles.authMobileBrand}>
            <div className={styles.authStoryBrand}>
              <span className={styles.authStoryMark}>T</span>
              <span>
                <strong>T TRANSFERT</strong>
                <small>{locale === "fr" ? "L’argent, en mouvement." : "Money in motion."}</small>
              </span>
            </div>
            <div className={styles.authStoryRegion}>
              <span className={`${styles.authStoryFlag} ${styles.chadFlag}`} aria-hidden="true" />
              <span>TD</span>
              <span className={styles.authStoryRegionDivider}>↔</span>
              <span className={`${styles.authStoryFlag} ${styles.senegalFlag}`} aria-hidden="true" />
              <span>SN</span>
            </div>
          </div>
          <div className={styles.authCardBadge}><ShieldCheck size={15} />{locale === "fr" ? "CONNEXION SÉCURISÉE" : "SECURE SIGN IN"}</div>
          <h1>{locale === "fr" ? "Connectez-vous à votre espace." : "Sign in to your account."}</h1>
          <p className={styles.intro}>
            {locale === "fr"
              ? "Utilisez votre numéro pour accéder à votre espace T Transfert."
              : "Sign in with your phone number to access your T Transfert workspace."}
          </p>
          <form className={styles.form} onSubmit={submit}>
            <label>
              {locale === "fr" ? "Numéro de téléphone" : "Phone number"}
              <span className={styles.phoneEntry}>
                <span className={styles.phoneCountryPicker}>
                  <span
                    aria-hidden="true"
                    className={`${styles.phoneFlag} ${phoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag}`}
                  />
                  <select
                    aria-label={locale === "fr" ? "Pays et indicatif téléphonique" : "Country calling code"}
                    onChange={(event) => setPhoneCountry(event.target.value === "TD" ? "TD" : "SN")}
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
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={phoneCountryDetails[phoneCountry].placeholder}
                  required
                  value={phone}
                />
              </span>
              <small className={styles.phoneHint}>
                {locale === "fr"
                  ? "L’indicatif du pays sélectionné sera ajouté automatiquement."
                  : "The selected country code will be added automatically."}
              </small>
            </label>
            <label>
              {locale === "fr" ? "Mot de passe" : "Password"}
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
              {submitting
                ? (locale === "fr" ? "Connexion…" : "Signing in…")
                : (locale === "fr" ? "Se connecter" : "Sign in")}
              <ArrowRight size={17} />
            </button>
          </form>
          <div className={styles.signupNotice}>
            <ShieldCheck size={17} />
            <p>
              {locale === "fr"
                ? "L’inscription publique client est momentanément fermée. Contactez un administrateur pour créer votre compte."
                : "Public client registration is currently closed. Contact an administrator to create your account."}
            </p>
          </div>
          <p className={styles.securityNote}>
            {locale === "fr"
              ? "Votre numéro sécurise la connexion et permet de retrouver les transferts associés à votre compte."
              : "Your phone number secures sign-in and helps find transfers linked to your account."}
          </p>
        </section>
      </div>
    </main>
  );
}
