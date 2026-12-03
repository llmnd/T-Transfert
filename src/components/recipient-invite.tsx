"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { ArrowRight, CheckCircle2, LockKeyhole, QrCode } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Locale } from "@/lib/types";
import styles from "@/styles/recipient-invite.module.css";

type RecipientInviteDetails = {
  receipt_number: string;
  sender_name: string;
  recipient_name: string;
  recipient_phone: string | null;
  created_at: string;
  amount_sent: string;
  source_currency: "XOF" | "XAF";
  fee_percent: string;
  fee_amount: string;
  sender_pays_fee: boolean;
  source_point_name: string;
  source_city: string;
  amount_to_receive: string;
  destination_currency: "XOF" | "XAF";
  destination_point_name: string;
  destination_city: string;
  status: "awaiting_payout" | "paid" | "cancelled" | "cancelled_pending_refund" | "cancelled_refunded";
  qr_reference: string | null;
  paid_at: string | null;
  payout_method: "cash" | "wave" | null;
  payout_reference: string | null;
};

const COPY = {
  fr: {
    loading: "Chargement de votre invitation…",
    errorTitle: "Invitation indisponible",
    retry: "Réessayer",
    transfer: "Transfert à recevoir",
    receipt: "Reçu",
    sender: "Expéditeur",
    recipient: "Bénéficiaire",
    sentAt: "Date d’envoi",
    phone: "Téléphone",
    amount: "Montant à recevoir",
    location: "Point de service",
    details: "Détails du transfert",
    sentAmount: "Montant envoyé",
    sourcePoint: "Point d’envoi",
    transferFees: "Frais de transfert",
    feeResponsibility: "Prise en charge des frais",
    feeTreatmentSender: "Réglés par l’expéditeur",
    feeTreatmentRecipient: "Déduits à destination",
    showQr: "Votre code à présenter à l’agent",
    identity: "Pour recevoir en espèces, présentez ce QR au point de service avec une pièce d’identité correspondant au nom du bénéficiaire.",
    noAccount: "Vous pouvez recevoir ce transfert sans créer de compte.",
    choose: "Répondez au message WhatsApp pour choisir : espèces au point de service ou réception sur Wave, selon les options proposées par l’agent.",
    accountTitle: "Créer un compte (facultatif)",
    accountDescription: "Vérifiez ou corrigez votre nom, puis choisissez un mot de passe pour retrouver vos transferts plus facilement.",
    fullName: "Nom complet",
    password: "Mot de passe (12 caractères minimum)",
    confirmPassword: "Confirmer le mot de passe",
    createAccount: "Créer mon compte",
    creating: "Création…",
    signIn: "J’ai déjà un compte",
    passwordMismatch: "Les mots de passe ne correspondent pas.",
    accountCreated: "Compte créé. Ouverture de votre espace…",
    paid: "Transfert déjà payé",
    paidDescription: "Ce lien reste consultable comme preuve, mais le code ne permet plus de recevoir les fonds une seconde fois.",
    payoutCash: "Remise en espèces confirmée",
    payoutWave: "Versement Wave confirmé",
    payoutReference: "Référence Wave",
    cancelled: "Transfert annulé",
    cancelledDescription: "Ce transfert ne peut plus être reçu. Contactez l’agence émettrice si vous avez besoin d’aide.",
    brand: "T TRANSFERT",
  },
  en: {
    loading: "Loading your invitation…",
    errorTitle: "Invitation unavailable",
    retry: "Try again",
    transfer: "Transfer waiting for you",
    receipt: "Receipt",
    sender: "Sender",
    recipient: "Recipient",
    sentAt: "Sent on",
    phone: "Phone",
    amount: "Amount to receive",
    location: "Service point",
    details: "Transfer details",
    sentAmount: "Amount sent",
    sourcePoint: "Sending point",
    transferFees: "Transfer fees",
    feeResponsibility: "Fee responsibility",
    feeTreatmentSender: "Paid by the sender",
    feeTreatmentRecipient: "Deducted at destination",
    showQr: "Your code to show the agent",
    identity: "For cash, show this QR at the service point with an identity document matching the recipient’s name.",
    noAccount: "You can receive this transfer without creating an account.",
    choose: "Reply to the WhatsApp message to choose cash at the service point or receipt by Wave, based on the agent’s options.",
    accountTitle: "Create an account (optional)",
    accountDescription: "Check or correct your name, then choose a password to find your transfers more easily.",
    fullName: "Full name",
    password: "Password (at least 12 characters)",
    confirmPassword: "Confirm password",
    createAccount: "Create my account",
    creating: "Creating…",
    signIn: "I already have an account",
    passwordMismatch: "The passwords do not match.",
    accountCreated: "Account created. Opening your workspace…",
    paid: "Transfer already paid",
    paidDescription: "This link remains available as proof, but the code can no longer be used to receive the funds a second time.",
    payoutCash: "Cash payout confirmed",
    payoutWave: "Wave payout confirmed",
    payoutReference: "Wave reference",
    cancelled: "Transfer cancelled",
    cancelledDescription: "This transfer can no longer be received. Contact the sending agency if you need help.",
    brand: "T TRANSFERT",
  },
} as const;

function getErrorMessage(payload: unknown, fallback: string): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "detail" in payload &&
    typeof payload.detail === "string"
  ) {
    return payload.detail;
  }
  return fallback;
}

function formatCurrencyAmount(
  amount: string,
  currency: "XOF" | "XAF",
  locale: Locale,
): string {
  const formatted = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    maximumFractionDigits: 0,
  }).format(Number(amount));
  return `${formatted} ${currency}`;
}

export function RecipientInvite({ locale, reference }: { locale: Locale; reference: string }) {
  const copy = COPY[locale];
  const router = useRouter();
  const [invite, setInvite] = useState<RecipientInviteDetails | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qrError, setQrError] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accountError, setAccountError] = useState("");
  const [accountCreated, setAccountCreated] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);

  useEffect(() => {
    let active = true;

    apiFetch(`/api/public/invites/${encodeURIComponent(reference)}`)
      .then(async (response) => {
        if (!response.ok) {
          const payload: unknown = await response.json();
          throw new Error(getErrorMessage(payload, copy.errorTitle));
        }
        const details = (await response.json()) as RecipientInviteDetails;
        if (active) {
          setInvite(details);
          setFullName(details.recipient_name);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : copy.errorTitle);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [copy.errorTitle, reference]);

  useEffect(() => {
    if (invite?.status !== "awaiting_payout") return;

    let active = true;
    const refreshInvite = async () => {
      try {
        const response = await apiFetch(`/api/public/invites/${encodeURIComponent(reference)}`);
        if (!response.ok) {
          const payload: unknown = await response.json();
          throw new Error(getErrorMessage(payload, copy.errorTitle));
        }
        const details = (await response.json()) as RecipientInviteDetails;
        if (active) {
          setInvite(details);
          setError("");
        }
      } catch (refreshError: unknown) {
        if (active) {
          setError(refreshError instanceof Error ? refreshError.message : copy.errorTitle);
        }
      }
    };

    const intervalId = window.setInterval(() => void refreshInvite(), 15000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [copy.errorTitle, invite?.status, reference]);

  useEffect(() => {
    if (!invite?.qr_reference) {
      return;
    }

    let active = true;
    QRCode.toDataURL(invite.qr_reference, {
      errorCorrectionLevel: "H",
      margin: 1,
      width: 320,
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch((qrGenerationError: unknown) => {
        if (active) {
          setQrError(
            qrGenerationError instanceof Error
              ? qrGenerationError.message
              : "QR generation failed.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [invite?.qr_reference]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountError("");
    if (password !== confirmPassword) {
      setAccountError(copy.passwordMismatch);
      return;
    }

    setCreatingAccount(true);
    try {
      const response = await apiFetch(
        `/api/public/invites/${encodeURIComponent(reference)}/account`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ full_name: fullName, password }),
        },
      );
      if (!response.ok) {
        const payload: unknown = await response.json();
        throw new Error(getErrorMessage(payload, copy.errorTitle));
      }

      setAccountCreated(true);
      router.push(`/${locale}`);
    } catch (signupError: unknown) {
      setAccountError(
        signupError instanceof Error ? signupError.message : copy.errorTitle,
      );
      setCreatingAccount(false);
    }
  }

  const amount = invite
    ? formatCurrencyAmount(invite.amount_to_receive, invite.destination_currency, locale)
    : "";
  const sentAmount = invite
    ? formatCurrencyAmount(invite.amount_sent, invite.source_currency, locale)
    : "";
  const transferFee = invite
    ? formatCurrencyAmount(invite.fee_amount, invite.source_currency, locale)
    : "";
  const sentAt = invite
    ? new Date(invite.created_at).toLocaleString(locale === "fr" ? "fr-FR" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";
  const isPending = invite?.status === "awaiting_payout";
  const isPaid = invite?.status === "paid";

  return (
    <main className={styles.page}>
      <article className={styles.card}>
        <header className={styles.header}>
          <span className={styles.brandSeal}>T</span>
          <strong>{copy.brand}</strong>
        </header>

        {loading ? (
          <p aria-live="polite" className={styles.message}>{copy.loading}</p>
        ) : error ? (
          <section aria-live="assertive" className={styles.message}>
            <h1>{copy.errorTitle}</h1>
            <p>{error}</p>
            <button className={styles.secondaryButton} onClick={() => window.location.reload()} type="button">
              {copy.retry}
            </button>
          </section>
        ) : invite ? (
          <>
            <div className={styles.heading}>
              <span className={styles.eyebrow}>{copy.receipt} {invite.receipt_number}</span>
              <h1>{isPending ? copy.transfer : isPaid ? copy.paid : copy.cancelled}</h1>
            </div>

            <section className={styles.summary} aria-label={copy.transfer}>
              <div>
                <span>{copy.sender}</span>
                <strong>{invite.sender_name}</strong>
              </div>
              <div>
                <span>{copy.sentAt}</span>
                <strong>{sentAt}</strong>
              </div>
              <div>
                <span>{copy.recipient}</span>
                <strong>{invite.recipient_name}</strong>
              </div>
              <div className={styles.amountRow}>
                <span>{copy.amount}</span>
                <strong>{amount}</strong>
              </div>
              <div>
                <span>{copy.location}</span>
                <strong>{invite.destination_point_name} · {invite.destination_city}</strong>
              </div>
            </section>

            <details className={styles.transferDetails}>
              <summary>{copy.details}</summary>
              <dl className={styles.prefilledDetails}>
                <div>
                  <dt>{copy.sentAmount}</dt>
                  <dd>{sentAmount}</dd>
                </div>
                <div>
                  <dt>{copy.sourcePoint}</dt>
                  <dd>{invite.source_point_name} · {invite.source_city}</dd>
                </div>
                <div>
                  <dt>{copy.transferFees} ({invite.fee_percent} %)</dt>
                  <dd>{transferFee}</dd>
                </div>
                <div>
                  <dt>{copy.feeResponsibility}</dt>
                  <dd>{invite.sender_pays_fee ? copy.feeTreatmentSender : copy.feeTreatmentRecipient}</dd>
                </div>
              </dl>
            </details>

            {isPending && invite.qr_reference ? (
              <>
                <section className={styles.qrCard}>
                  <div className={styles.qrFrame}>
                    {qrDataUrl ? (
                      <Image
                        alt={copy.showQr}
                        className={styles.qrImage}
                        height={320}
                        src={qrDataUrl}
                        unoptimized
                        width={320}
                      />
                    ) : (
                      <span className={styles.qrPlaceholder}><QrCode size={64} /></span>
                    )}
                  </div>
                  <h2>{copy.showQr}</h2>
                  <p>{copy.identity}</p>
                  {qrError ? <p className={styles.errorText}>{qrError}</p> : null}
                </section>

                <section className={styles.accountSection}>
                  <div className={styles.accountIntro}>
                    <CheckCircle2 size={20} />
                    <div>
                      <strong>{copy.noAccount}</strong>
                      <p>{copy.choose}</p>
                    </div>
                  </div>
                  <details className={styles.accountDetails}>
                    <summary>{copy.accountTitle}</summary>
                    <p>{copy.accountDescription}</p>
                    <dl className={styles.prefilledDetails}>
                      <div><dt>{copy.phone}</dt><dd>{invite.recipient_phone ?? "—"}</dd></div>
                    </dl>
                    <form className={styles.accountForm} onSubmit={(event) => void createAccount(event)}>
                      <label>
                        {copy.fullName}
                        <input
                          autoComplete="name"
                          maxLength={200}
                          minLength={2}
                          onChange={(event) => setFullName(event.currentTarget.value)}
                          required
                          type="text"
                          value={fullName}
                        />
                      </label>
                      <label>
                        {copy.password}
                        <input
                          autoComplete="new-password"
                          maxLength={128}
                          minLength={12}
                          onChange={(event) => setPassword(event.currentTarget.value)}
                          required
                          type="password"
                          value={password}
                        />
                      </label>
                      <label>
                        {copy.confirmPassword}
                        <input
                          autoComplete="new-password"
                          maxLength={128}
                          minLength={12}
                          onChange={(event) => setConfirmPassword(event.currentTarget.value)}
                          required
                          type="password"
                          value={confirmPassword}
                        />
                      </label>
                      {accountError ? (
                        <p aria-live="assertive" className={styles.errorText}>{accountError}</p>
                      ) : null}
                      {accountCreated ? (
                        <p aria-live="polite" className={styles.successText}>{copy.accountCreated}</p>
                      ) : null}
                      <button className={styles.primaryButton} disabled={creatingAccount} type="submit">
                        {creatingAccount ? copy.creating : copy.createAccount}
                        <ArrowRight size={17} />
                      </button>
                    </form>
                    <a className={styles.signInLink} href={`/${locale}`}>
                      <LockKeyhole size={16} /> {copy.signIn}
                    </a>
                  </details>
                </section>
              </>
            ) : isPaid ? (
              <section className={styles.closedState}>
                <CheckCircle2 size={42} />
                <p>{invite.payout_method === "wave" ? copy.payoutWave : copy.payoutCash}</p>
                <span>{copy.paidDescription}</span>
                {invite.payout_method === "wave" && invite.payout_reference ? (
                  <div className={styles.reference}>
                    <span>{copy.payoutReference}</span>
                    <strong>{invite.payout_reference}</strong>
                  </div>
                ) : null}
              </section>
            ) : (
              <section className={styles.closedState}>
                <p>{copy.cancelled}</p>
                <span>{copy.cancelledDescription}</span>
              </section>
            )}
          </>
        ) : null}
      </article>
    </main>
  );
}
