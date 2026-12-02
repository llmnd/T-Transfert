"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import {
  ArrowRight,
  BadgePercent,
  Building2,
  Camera,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  EyeOff,
  Globe2,
  Home,
  LogOut,
  Plus,
  Printer,
  QrCode,
  Settings,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import type { IScannerControls } from "@zxing/browser";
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
type WorkspacePage = "overview" | "accounts" | "points" | "agents" | "pricing" | "operations" | "payouts" | "transfers" | "security";
type ClientPage = "overview" | "transfers" | "pricing" | "security";
type CountryCode = "SN" | "TD";
type CurrencyCode = "XOF" | "XAF";
type PointSummary = {
  id: string;
  name: string;
  city: string;
  country_code: CountryCode;
  active: boolean;
};
type AgentSummary = {
  id: string;
  full_name: string;
  phone: string;
  role: "agent";
};
type ClientSummary = {
  id: string;
  full_name: string;
  phone: string;
  role: "client";
};
type AgentAssignment = {
  point_id: string;
  agent_id: string;
  agent_name: string;
  agent_phone: string;
  point: PointSummary;
  assigned_at: string;
};
type FeeRule = {
  source_country: CountryCode;
  destination_country: CountryCode;
  fee_percent: string;
  exchange_rate: string | null;
  active: boolean;
};
type PayoutMethod = "cash" | "wave";
type AgentPoints = {
  assigned_points: PointSummary[];
  available_destinations: PointSummary[];
};
type TransferOperation = {
  id: string;
  receipt_number: string;
  sender_name: string;
  recipient_name: string;
  source_country: CountryCode;
  destination_country: CountryCode;
  source_currency: CurrencyCode;
  destination_currency: CurrencyCode;
  amount_sent: string;
  fee_percent: string;
  fee_amount: string;
  sender_pays_fee: boolean;
  exchange_rate: string | null;
  amount_to_receive: string;
  payout_method: PayoutMethod | null;
  payout_reference: string | null;
  payout_fee_amount: string;
  source_point: PointSummary;
  destination_point: PointSummary;
  status: "awaiting_payout" | "paid" | "cancelled";
  created_at: string;
  paid_at: string | null;
  qr_reference: string | null;
};
type TransferReceipt = TransferOperation & {
  sender_phone: string | null;
  recipient_phone: string | null;
};
type TransferPreview = {
  feeCents: bigint;
  collectionCents: bigint;
  cashReceiveCents: bigint;
  waveFeeCents: bigint;
  waveReceiveCents: bigint | null;
};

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

async function ensureSuccess(response: Response, fallback: string): Promise<void> {
  if (response.ok) return;
  const payload: unknown = await response.json();
  throw new Error(responseMessage(payload, fallback));
}

async function fetchJson<T>(path: string, fallback: string): Promise<T> {
  const response = await apiFetch(path);
  await ensureSuccess(response, fallback);
  return response.json();
}

function formatAmount(value: string, currency: CurrencyCode): string {
  const cents = parseScaledDecimal(value, 2);
  if (cents === null) throw new Error("Montant reçu invalide.");
  return formatCents(cents, currency);
}

function parseScaledDecimal(value: string, scale: number): bigint | null {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(value.trim());
  if (!match || (match[2]?.length ?? 0) > scale) return null;
  const fraction = (match[2] ?? "").padEnd(scale, "0");
  return BigInt(`${match[1]}${fraction}`);
}

function formatCents(cents: bigint, currency: CurrencyCode): string {
  const hundred = BigInt(100);
  const whole = (cents / hundred).toLocaleString("fr-FR");
  const fraction = (cents % hundred).toString().padStart(2, "0");
  return `${whole},${fraction} ${currency}`;
}

function calculateWaveFeeCents(amount: string, exchangeRate: string | null): bigint | null {
  if (!exchangeRate) return null;
  const amountCents = parseScaledDecimal(amount, 2);
  const rate = parseScaledDecimal(exchangeRate, 8);
  if (amountCents === null || rate === null) return null;
  const numerator = amountCents * rate * BigInt(10000);
  const denominator = BigInt(100000000000000);
  return (numerator + denominator / BigInt(2)) / denominator;
}

function calculatePreview(
  amount: string,
  rule: FeeRule | undefined,
  senderPaysFee: boolean,
): TransferPreview | null {
  if (!rule?.exchange_rate) return null;
  const amountCents = parseScaledDecimal(amount, 2);
  const feePercent = parseScaledDecimal(rule.fee_percent, 4);
  const exchangeRate = parseScaledDecimal(rule.exchange_rate, 8);
  if (amountCents === null || feePercent === null || exchangeRate === null || amountCents <= BigInt(0)) {
    return null;
  }

  const feeCents = (amountCents * feePercent + BigInt(500000)) / BigInt(1000000);
  const amountAfterFee = amountCents - feeCents;
  const toDestinationCurrency = (sourceCents: bigint) =>
    (sourceCents * exchangeRate + BigInt(50000000)) / BigInt(100000000);
  const cashReceiveCents = toDestinationCurrency(senderPaysFee ? amountCents : amountAfterFee);
  if (amountAfterFee <= BigInt(0) || cashReceiveCents <= BigInt(0)) return null;
  const waveEligible = rule.source_country === "TD" && rule.destination_country === "SN";
  const waveFeeCents = waveEligible
    ? calculateWaveFeeCents(amount, rule.exchange_rate) ?? BigInt(0)
    : BigInt(0);
  const waveReceiveCents = waveEligible ? cashReceiveCents - waveFeeCents : null;
  if (waveReceiveCents !== null && waveReceiveCents <= BigInt(0)) return null;
  return {
    feeCents,
    collectionCents: amountCents + (senderPaysFee ? feeCents : BigInt(0)),
    cashReceiveCents,
    waveFeeCents,
    waveReceiveCents,
  };
}

function countryName(code: CountryCode): string {
  return code === "SN" ? "Sénégal" : "Tchad";
}

function currencyForCountry(code: CountryCode): CurrencyCode {
  return code === "SN" ? "XOF" : "XAF";
}

function operationStatus(status: TransferOperation["status"]): string {
  if (status === "awaiting_payout") return "En attente de retrait";
  if (status === "paid") return "Payé";
  return "Annulé";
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
  const [page, setPage] = useState<WorkspacePage>(
    isAdmin ? "accounts" : user.role === "agent" ? "operations" : "overview",
  );
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [points, setPoints] = useState<PointSummary[]>([]);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [assignments, setAssignments] = useState<AgentAssignment[]>([]);
  const [feeRules, setFeeRules] = useState<FeeRule[]>([]);
  const [agentPoints, setAgentPoints] = useState<AgentPoints | null>(null);
  const [operations, setOperations] = useState<TransferOperation[]>([]);
  const [depositReceiptId, setDepositReceiptId] = useState<string | null>(null);
  const [scannedOperation, setScannedOperation] = useState<TransferOperation | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrLookupError, setQrLookupError] = useState("");
  const [qrLookupLoading, setQrLookupLoading] = useState(false);
  const [depositKey, setDepositKey] = useState("");
  const [selectedSourcePointId, setSelectedSourcePointId] = useState("");
  const [selectedDestinationPointId, setSelectedDestinationPointId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [senderPaysFee, setSenderPaysFee] = useState(false);

  const navigation: { id: WorkspacePage; label: string }[] = user.role === "admin"
    ? [
        { id: "accounts", label: "Comptes" },
        { id: "points", label: "Points de vente" },
        { id: "agents", label: "Agents" },
        { id: "pricing", label: "Frais et taux" },
      ]
    : user.role === "agent"
      ? [
          { id: "operations", label: "Opérations" },
          { id: "payouts", label: "Paiements" },
        ]
      : [
          { id: "overview", label: "Mon espace" },
          { id: "transfers", label: "Mes transferts" },
          { id: "pricing", label: "Tarifs" },
          { id: "security", label: "Sécurité" },
        ];

  useEffect(() => {
    let active = true;

    async function loadWorkspace() {
      try {
        if (user.role === "admin") {
          const [loadedPoints, loadedAgents, loadedClients, loadedAssignments, loadedFeeRules] = await Promise.all([
            fetchJson<PointSummary[]>("/api/admin/points", "Chargement des points impossible."),
            fetchJson<AgentSummary[]>("/api/admin/agents", "Chargement des agents impossible."),
            fetchJson<ClientSummary[]>("/api/admin/clients", "Chargement des clients impossible."),
            fetchJson<AgentAssignment[]>("/api/admin/point-agents", "Chargement des affectations impossible."),
            fetchJson<FeeRule[]>("/api/admin/fee-rules", "Chargement des tarifs impossible."),
          ]);
          if (active) {
            setPoints(loadedPoints);
            setAgents(loadedAgents);
            setClients(loadedClients);
            setAssignments(loadedAssignments);
            setFeeRules(loadedFeeRules);
          }
        } else if (user.role === "agent") {
          const [loadedPoints, loadedOperations, loadedFees] = await Promise.all([
            fetchJson<AgentPoints>("/api/agent/points", "Chargement des points de vente impossible."),
            fetchJson<{ items: TransferOperation[] }>("/api/agent/operations", "Chargement des opérations impossible."),
            fetchJson<FeeRule[]>("/api/fees", "Chargement des tarifs impossible."),
          ]);
          if (active) {
            setAgentPoints(loadedPoints);
            setOperations(loadedOperations.items);
            setFeeRules(loadedFees);
          }
        } else {
          const [loadedTransfers, loadedFees] = await Promise.all([
            fetchJson<{ items: TransferOperation[] }>(
              "/api/client/transfers",
              "Chargement des transferts impossible.",
            ),
            fetchJson<FeeRule[]>("/api/fees", "Chargement des tarifs impossible."),
          ]);
          if (active) {
            setOperations(loadedTransfers.items);
            setFeeRules(loadedFees);
          }
        }
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Chargement des données impossible.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadWorkspace();
    return () => {
      active = false;
    };
  }, [user.role, reloadVersion]);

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
      setReloadVersion((version) => version + 1);
    } catch (createError: unknown) {
      setError(createError instanceof Error ? createError.message : "Création du compte impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function createPoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      const response = await apiFetch("/api/admin/points", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          name: String(values.get("name") ?? ""),
          city: String(values.get("city") ?? ""),
          country_code: String(values.get("country_code") ?? ""),
        }),
      });
      await ensureSuccess(response, "Création du point impossible.");
      setNotice("Le point de vente a été créé.");
      form.reset();
      setReloadVersion((version) => version + 1);
    } catch (createError: unknown) {
      setError(createError instanceof Error ? createError.message : "Création du point impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function assignAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const values = new FormData(event.currentTarget);
    try {
      const response = await apiFetch("/api/admin/point-agents", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          point_id: String(values.get("point_id") ?? ""),
          agent_id: String(values.get("agent_id") ?? ""),
        }),
      });
      await ensureSuccess(response, "Affectation de l’agent impossible.");
      setNotice("L’agent a été affecté au point de vente.");
      setReloadVersion((version) => version + 1);
    } catch (assignError: unknown) {
      setError(assignError instanceof Error ? assignError.message : "Affectation de l’agent impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function endAssignment(assignment: AgentAssignment) {
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/admin/point-agents/end", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ point_id: assignment.point_id, agent_id: assignment.agent_id }),
      });
      await ensureSuccess(response, "Retrait de l’affectation impossible.");
      setNotice("L’affectation a été terminée.");
      setReloadVersion((version) => version + 1);
    } catch (endError: unknown) {
      setError(endError instanceof Error ? endError.message : "Retrait de l’affectation impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveFeeRule(
    event: FormEvent<HTMLFormElement>,
    sourceCountry: CountryCode,
    destinationCountry: CountryCode,
  ) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const values = new FormData(event.currentTarget);
    try {
      const response = await apiFetch("/api/admin/fee-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          source_country: sourceCountry,
          destination_country: destinationCountry,
          fee_percent: String(values.get("fee_percent") ?? ""),
          exchange_rate: String(values.get("exchange_rate") ?? ""),
          active: values.get("active") === "on",
        }),
      });
      await ensureSuccess(response, "Enregistrement du tarif impossible.");
      setNotice(`Tarif ${countryName(sourceCountry)} → ${countryName(destinationCountry)} enregistré.`);
      setReloadVersion((version) => version + 1);
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : "Enregistrement du tarif impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function recordDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    setDepositReceiptId(null);
    const form = event.currentTarget;
    const values = new FormData(form);
    const requestKey = depositKey || crypto.randomUUID();
    setDepositKey(requestKey);
    try {
      const response = await apiFetch("/api/agent/operations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
          "Idempotency-Key": requestKey,
        },
        body: JSON.stringify({
          sender_name: String(values.get("sender_name") ?? ""),
          sender_phone: String(values.get("sender_phone") ?? "") || null,
          recipient_name: String(values.get("recipient_name") ?? ""),
          recipient_phone: String(values.get("recipient_phone") ?? ""),
          amount_sent: String(values.get("amount_sent") ?? ""),
          sender_pays_fee: senderPaysFee,
          source_point_id: String(values.get("source_point_id") ?? ""),
          destination_point_id: String(values.get("destination_point_id") ?? ""),
        }),
      });
      await ensureSuccess(response, "Enregistrement du transfert impossible.");
      const created: Pick<
        TransferOperation,
        | "id"
        | "receipt_number"
        | "amount_sent"
        | "fee_amount"
        | "sender_pays_fee"
        | "source_currency"
        | "amount_to_receive"
        | "destination_currency"
      > = await response.json();
      setDepositReceiptId(created.id);
      const principalCents = parseScaledDecimal(created.amount_sent, 2);
      const feeCents = parseScaledDecimal(created.fee_amount, 2);
      if (principalCents === null || feeCents === null) {
        throw new Error("Le serveur a renvoyé un montant de reçu invalide.");
      }
      const amountToCollect = principalCents + (created.sender_pays_fee ? feeCents : BigInt(0));
      setNotice(
        `Transfert ${created.receipt_number} enregistré. Frais : ${formatAmount(created.fee_amount, created.source_currency)}. ` +
        `À encaisser : ${formatCents(amountToCollect, created.source_currency)}. ` +
        `Montant bénéficiaire estimé en espèces : ${formatAmount(created.amount_to_receive, created.destination_currency)}.`,
      );
      setDepositKey("");
      setSelectedSourcePointId("");
      setSelectedDestinationPointId("");
      setAmountInput("");
      setSenderPaysFee(false);
      form.reset();
      setReloadVersion((version) => version + 1);
    } catch (depositError: unknown) {
      setError(depositError instanceof Error ? depositError.message : "Enregistrement du transfert impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmPayout(
    event: FormEvent<HTMLFormElement>,
    operationId: string,
    payoutMethod: PayoutMethod,
    payoutReference: string,
  ) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch(`/api/agent/operations/${encodeURIComponent(operationId)}/payout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          identity_and_payout_confirmed: true,
          payout_method: payoutMethod,
          payout_reference: payoutMethod === "wave" ? payoutReference : null,
        }),
      });
      await ensureSuccess(response, "Confirmation du paiement impossible.");
      setNotice(payoutMethod === "wave"
        ? "Le paiement Wave a été enregistré avec sa référence."
        : "Le retrait en espèces a été confirmé.");
      setScannedOperation((current) => current?.id === operationId ? null : current);
      setReloadVersion((version) => version + 1);
    } catch (payoutError: unknown) {
      setError(payoutError instanceof Error ? payoutError.message : "Confirmation du paiement impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  async function lookupPayoutByQr(reference: string) {
    setQrLookupLoading(true);
    setQrLookupError("");
    setScannedOperation(null);
    setNotice("");
    try {
      const response = await apiFetch("/api/agent/operations/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ reference }),
      });
      await ensureSuccess(response, "Reçu introuvable pour un point auquel vous êtes affecté.");
      const operation: TransferOperation = await response.json();
      setScannedOperation(operation);
      setNotice(operation.status === "awaiting_payout"
        ? "Reçu trouvé. Vérifiez la pièce d’identité avant toute remise d’espèces."
        : operation.status === "paid"
          ? "Ce transfert a déjà été payé."
          : "Ce transfert a été annulé.");
    } catch (lookupError: unknown) {
      setQrLookupError(lookupError instanceof Error
        ? lookupError.message
        : "La recherche du reçu a échoué.");
    } finally {
      setQrLookupLoading(false);
    }
  }

  const pageTitle = navigation.find((item) => item.id === page)?.label ?? "Mon espace";
  const activePoints = points.filter((point) => point.active);
  const activeAgents = agents.filter((agent) => agent.role === "agent");
  const assignedPointIds = new Set(agentPoints?.assigned_points.map((point) => point.id) ?? []);
  const otherPendingPayouts = operations.filter((operation) =>
    operation.status === "awaiting_payout"
    && assignedPointIds.has(operation.destination_point.id)
    && operation.id !== scannedOperation?.id,
  );
  const selectedSourcePoint = agentPoints?.assigned_points.find((point) => point.id === selectedSourcePointId);
  const selectedDestinationPoint = agentPoints?.available_destinations.find(
    (point) => point.id === selectedDestinationPointId,
  );
  const selectedFeeRule = feeRules.find(
    (rule) => rule.source_country === selectedSourcePoint?.country_code
      && rule.destination_country === selectedDestinationPoint?.country_code,
  );
  const transferPreview = calculatePreview(amountInput, selectedFeeRule, senderPaysFee);
  const eligibleDestinations = agentPoints?.available_destinations.filter(
    (point) => !selectedSourcePoint || point.country_code !== selectedSourcePoint.country_code,
  ) ?? [];
  const depositBlockReason = !agentPoints
    ? error
      ? "Impossible de charger les points et les tarifs. Vérifiez la connexion au backend."
      : "Chargement des points et des tarifs…"
    : !agentPoints.assigned_points.length
      ? "Aucun point de départ ne vous est affecté. Contactez un administrateur."
      : !selectedSourcePoint
        ? "Sélectionnez le point de départ auquel vous êtes affecté."
        : !eligibleDestinations.length
          ? "Aucun point de retrait actif n’existe dans le pays opposé. Demandez à un administrateur d’en créer un."
          : !selectedDestinationPoint
            ? "Sélectionnez un point de retrait déjà configuré par un administrateur."
            : !selectedFeeRule
              ? "Aucun tarif actif n’est configuré pour ce trajet."
              : !selectedFeeRule.exchange_rate
                ? "Le taux de change de ce trajet n’est pas configuré."
                : !amountInput
                  ? "Saisissez le montant pour afficher l’estimation."
                  : !transferPreview
                    ? "Le montant saisi est invalide ou trop faible après déduction des frais."
                    : null;
  const pendingByCurrency = operations
    .filter((operation) => operation.status === "awaiting_payout")
    .reduce<Record<CurrencyCode, bigint>>((totals, operation) => {
      const cents = parseScaledDecimal(operation.amount_to_receive, 2);
      if (cents === null) throw new Error("Montant reçu invalide.");
      totals[operation.destination_currency] += cents;
      return totals;
    }, { XOF: BigInt(0), XAF: BigInt(0) });

  if (user.role === "client") {
    return (
      <ClientWorkspace
        error={error}
        feeRules={feeRules}
        loading={loading}
        notice={notice}
        onNavigate={(nextPage) => {
          setPage(nextPage);
          setNotice("");
          setError("");
        }}
        onSignOut={() => void signOut()}
        operations={operations}
        page={page}
        pendingByCurrency={pendingByCurrency}
        user={user}
      />
    );
  }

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
        {loading ? <p className={styles.loading}>Chargement des données sécurisées…</p> : null}
        {page === "accounts" && isAdmin ? (
          <div className={styles.contentGrid}>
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
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Clients enregistrés</h2>
                <p>{clients.length} client(s) · noms et numéros de téléphone</p>
              </div>
              <div className={styles.list}>
                {clients.map((client) => (
                  <article className={styles.listRow} key={client.id}>
                    <div><strong>{client.full_name}</strong><span>{client.phone}</span></div>
                    <span className={styles.statusBadge}>Client</span>
                  </article>
                ))}
                {!clients.length ? <p className={styles.muted}>Aucun compte client n’a été créé.</p> : null}
              </div>
            </section>
          </div>
        ) : null}
        {page === "points" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Ajouter un point de vente</h2>
                <p>Les points doivent correspondre à un lieu de départ ou de retrait réel.</p>
              </div>
              <form className={styles.form} onSubmit={(event) => void createPoint(event)}>
                <label>Nom du point<input autoComplete="organization" maxLength={150} minLength={2} name="name" required /></label>
                <label>Ville<input maxLength={100} minLength={2} name="city" required /></label>
                <label>Pays
                  <select defaultValue="SN" name="country_code">
                    <option value="SN">Sénégal (XOF)</option>
                    <option value="TD">Tchad (XAF)</option>
                  </select>
                </label>
                <button className={styles.primaryButton} disabled={submitting} type="submit">
                  <Plus size={16} /> Ajouter le point
                </button>
              </form>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeading}><h2>Points enregistrés</h2><p>{points.length} point(s)</p></div>
              <div className={styles.list}>
                {points.map((point) => (
                  <article className={styles.listRow} key={point.id}>
                    <div><strong>{point.name}</strong><span>{point.city} · {countryName(point.country_code)}</span></div>
                    <span className={point.active ? styles.statusActive : styles.statusInactive}>{point.active ? "Actif" : "Inactif"}</span>
                  </article>
                ))}
                {!points.length ? <p className={styles.muted}>Aucun point de vente n’est configuré.</p> : null}
              </div>
            </section>
          </div>
        ) : null}
        {page === "agents" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Affecter un agent</h2>
                <p>Un agent peut être affecté à plusieurs points de vente.</p>
              </div>
              <form className={styles.form} onSubmit={(event) => void assignAgent(event)}>
                <label>Agent
                  <select defaultValue="" name="agent_id" required>
                    <option disabled value="">Choisir un agent</option>
                    {activeAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.full_name} · {agent.phone}</option>)}
                  </select>
                </label>
                <label>Point de vente
                  <select defaultValue="" name="point_id" required>
                    <option disabled value="">Choisir un point</option>
                    {activePoints.map((point) => <option key={point.id} value={point.id}>{point.name} · {point.city} ({point.country_code})</option>)}
                  </select>
                </label>
                <button className={styles.primaryButton} disabled={submitting || !activeAgents.length || !activePoints.length} type="submit">
                  Affecter l’agent <ArrowRight size={17} />
                </button>
              </form>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeading}><h2>Affectations actives</h2><p>Retirez une affectation lorsqu’elle n’est plus valable.</p></div>
              <div className={styles.list}>
                {assignments.map((assignment) => (
                  <article className={styles.listRow} key={`${assignment.point_id}-${assignment.agent_id}`}>
                    <div>
                      <strong>{assignment.agent_name}</strong>
                      <span>{assignment.agent_phone} · {assignment.point.name}, {assignment.point.city}</span>
                    </div>
                    <button
                      aria-label={`Terminer l’affectation de ${assignment.agent_name} à ${assignment.point.name}`}
                      className={styles.iconButton}
                      disabled={submitting}
                      onClick={() => void endAssignment(assignment)}
                      type="button"
                    >
                      <Trash2 size={16} />
                    </button>
                  </article>
                ))}
                {!assignments.length ? <p className={styles.muted}>Aucune affectation active.</p> : null}
              </div>
            </section>
          </div>
        ) : null}
        {page === "pricing" && isAdmin ? (
          <div className={styles.pricingGrid}>
            {([
              { source: "SN", destination: "TD", defaultFee: "2.00" },
              { source: "TD", destination: "SN", defaultFee: "7.00" },
            ] as const).map((corridor) => {
              const rule = feeRules.find(
                (item) => item.source_country === corridor.source && item.destination_country === corridor.destination,
              );
              return (
                <section className={styles.panel} key={`${corridor.source}-${corridor.destination}`}>
                  <div className={styles.panelHeading}>
                    <h2>{countryName(corridor.source)} → {countryName(corridor.destination)}</h2>
                    <p>Les frais sont déduits du montant remis par l’expéditeur. Le taux de change doit être fourni et validé par l’administrateur.</p>
                  </div>
                  <form className={styles.form} onSubmit={(event) => void saveFeeRule(event, corridor.source, corridor.destination)}>
                    <label>Frais (%)<input defaultValue={rule?.fee_percent ?? corridor.defaultFee} max="99.99" min="0" name="fee_percent" required step="0.01" type="number" /></label>
                    <label>Taux de change (1 unité source = ? destination)
                      <input defaultValue={rule?.exchange_rate ?? ""} min="0.00000001" name="exchange_rate" required step="0.00000001" type="number" />
                    </label>
                    <label className={styles.checkboxLabel}>
                      <input defaultChecked={rule?.active ?? true} name="active" type="checkbox" />
                      Tarif actif
                    </label>
                    {rule ? <p className={styles.rateSummary}>Actuellement : {rule.fee_percent}% · taux {rule.exchange_rate ?? "non renseigné"} · {rule.active ? "actif" : "inactif"}</p> : null}
                    <button className={styles.primaryButton} disabled={submitting} type="submit">
                      Enregistrer le tarif <ArrowRight size={17} />
                    </button>
                  </form>
                </section>
              );
            })}
          </div>
        ) : null}
        {page === "operations" && user.role === "agent" ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Enregistrer un dépôt</h2>
                <p>Saisissez le montant du transfert et indiquez si l’expéditeur règle les frais ou s’ils seront déduits à destination.</p>
              </div>
              <form className={styles.form} onSubmit={(event) => void recordDeposit(event)}>
                <label>Point de départ
                  <select
                    value={selectedSourcePointId}
                    name="source_point_id"
                    onChange={(event) => {
                      setSelectedSourcePointId(event.target.value);
                      setSelectedDestinationPointId("");
                      setDepositKey("");
                    }}
                    required
                  >
                    <option value="">Choisir le point de départ</option>
                    {agentPoints?.assigned_points.map((point) => <option key={point.id} value={point.id}>{point.name} · {point.city} ({point.country_code})</option>)}
                  </select>
                </label>
                <label>Point de retrait
                  <select
                    disabled={!selectedSourcePoint}
                    name="destination_point_id"
                    onChange={(event) => {
                      setSelectedDestinationPointId(event.target.value);
                      setDepositKey("");
                    }}
                    required
                    value={selectedDestinationPointId}
                  >
                    <option value="">Choisir le point de retrait</option>
                    {eligibleDestinations.map((point) => <option key={point.id} value={point.id}>{point.name} · {point.city} ({point.country_code})</option>)}
                  </select>
                </label>
                <label>Nom de l’expéditeur<input autoComplete="name" maxLength={200} minLength={2} name="sender_name" onChange={() => setDepositKey("")} required /></label>
                <label>Téléphone de l’expéditeur (facultatif)<input autoComplete="tel" maxLength={32} name="sender_phone" onChange={() => setDepositKey("")} /></label>
                <label>Nom du bénéficiaire<input maxLength={200} minLength={2} name="recipient_name" onChange={() => setDepositKey("")} required /></label>
                <label>Téléphone du bénéficiaire<input autoComplete="tel" maxLength={32} name="recipient_phone" onChange={() => setDepositKey("")} required /></label>
                <label>Montant du transfert (hors frais)
                  <input
                    min="0.01"
                    name="amount_sent"
                    onChange={(event) => {
                      setAmountInput(event.target.value);
                      setDepositKey("");
                    }}
                    required
                    step="0.01"
                    type="number"
                    value={amountInput}
                  />
                </label>
                <fieldset className={styles.feePayerChoices}>
                  <legend>Qui paie les frais de transfert ?</legend>
                  <label>
                    <input
                      checked={senderPaysFee}
                      name="sender_pays_fee"
                      onChange={() => {
                        setSenderPaysFee(true);
                        setDepositKey("");
                      }}
                      type="radio"
                    />
                    L’expéditeur paie les frais au dépôt
                  </label>
                  <label>
                    <input
                      checked={!senderPaysFee}
                      name="sender_pays_fee"
                      onChange={() => {
                        setSenderPaysFee(false);
                        setDepositKey("");
                      }}
                      type="radio"
                    />
                    Les frais sont déduits à destination
                  </label>
                </fieldset>
                {transferPreview && selectedFeeRule?.exchange_rate && selectedSourcePoint && selectedDestinationPoint ? (
                  <div className={styles.quotePanel} aria-live="polite">
                    <strong>Estimation avant enregistrement</strong>
                    <span>Frais transfert ({selectedFeeRule.fee_percent} %) : {formatCents(transferPreview.feeCents, currencyForCountry(selectedSourcePoint.country_code))}</span>
                    <span>À encaisser au dépôt : {formatCents(transferPreview.collectionCents, currencyForCountry(selectedSourcePoint.country_code))}</span>
                    <span>Remis en espèces : {formatCents(transferPreview.cashReceiveCents, currencyForCountry(selectedDestinationPoint.country_code))}</span>
                    {transferPreview.waveReceiveCents !== null ? (
                      <>
                        <span>Remis par Wave : {formatCents(transferPreview.waveReceiveCents, currencyForCountry(selectedDestinationPoint.country_code))} (supplément Wave 1 % déduit au retrait)</span>
                      </>
                    ) : null}
                    <small>Le bénéficiaire choisira espèces ou Wave au retrait. L’agent effectuera lui-même l’envoi Wave hors de l’application et enregistrera sa référence.</small>
                  </div>
                ) : null}
                {depositBlockReason ? <p className={styles.alert} role="status">{depositBlockReason}</p> : null}
                <button className={styles.primaryButton} disabled={submitting || depositBlockReason !== null} type="submit">
                  {submitting ? "Enregistrement…" : "Enregistrer le transfert"} <ArrowRight size={17} />
                </button>
              </form>
              {depositReceiptId ? (
                <ReceiptDownloadButton
                  endpoint={`/api/agent/operations/${encodeURIComponent(depositReceiptId)}/receipt`}
                  label="Télécharger le ticket de dépôt"
                />
              ) : null}
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeading}><h2>Opérations récentes</h2><p>Transferts associés à vos points de vente.</p></div>
              <OperationList operations={operations} />
            </section>
          </div>
        ) : null}
        {page === "payouts" && user.role === "agent" ? (
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <h2>Confirmer un retrait</h2>
              <p>Scannez le reçu, vérifiez l’identité et remettez les espèces ou effectuez l’envoi Wave avant d’enregistrer le paiement.</p>
            </div>
            <button
              className={styles.secondaryButton}
              disabled={qrLookupLoading}
              onClick={() => {
                setQrLookupError("");
                setQrScannerOpen(true);
              }}
              type="button"
            >
              <Camera size={17} /> Scanner un reçu QR
            </button>
            {qrLookupError ? <p className={styles.alert} role="alert">{qrLookupError}</p> : null}
            {qrLookupLoading ? <p className={styles.loading}>Recherche du reçu…</p> : null}
            <div className={styles.operationList}>
              {scannedOperation ? (
                <article className={styles.operationCard} key={scannedOperation.id}>
                  <OperationDetails operation={scannedOperation} />
                  {scannedOperation.status === "awaiting_payout" ? (
                    <PayoutConfirmationForm operation={scannedOperation} submitting={submitting} onConfirm={confirmPayout} />
                  ) : (
                    <p className={styles.muted}>
                      {scannedOperation.status === "paid"
                        ? "Ce transfert a déjà été payé; aucun nouveau paiement ne peut être confirmé."
                        : "Ce transfert est annulé; aucun paiement ne peut être confirmé."}
                    </p>
                  )}
                </article>
              ) : null}
              {otherPendingPayouts.map((operation) => (
                <article className={styles.operationCard} key={operation.id}>
                  <OperationDetails operation={operation} />
                  <PayoutConfirmationForm operation={operation} submitting={submitting} onConfirm={confirmPayout} />
                </article>
              ))}
              {!otherPendingPayouts.length ? (
                <p className={styles.muted}>
                  {scannedOperation?.status === "awaiting_payout"
                    ? "Aucun autre transfert en attente à vos points de vente."
                    : "Aucun transfert en attente de retrait à vos points de vente."}
                </p>
              ) : null}
            </div>
          </section>
        ) : null}
      </section>
      {user.role === "agent" ? (
        <AgentQrScanner
          isOpen={qrScannerOpen}
          onClose={() => setQrScannerOpen(false)}
          onScan={(reference) => void lookupPayoutByQr(reference)}
        />
      ) : null}
    </main>
  );
}

function PayoutConfirmationForm({
  operation,
  submitting,
  onConfirm,
}: {
  operation: TransferOperation;
  submitting: boolean;
  onConfirm: (
    event: FormEvent<HTMLFormElement>,
    operationId: string,
    payoutMethod: PayoutMethod,
    payoutReference: string,
  ) => Promise<void>;
}) {
  const waveAllowed =
    operation.source_country === "TD"
    && operation.destination_country === "SN"
    && operation.exchange_rate !== null;
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>("cash");
  const waveFeeCents = calculateWaveFeeCents(operation.amount_sent, operation.exchange_rate);
  const currentReceiveCents = parseScaledDecimal(operation.amount_to_receive, 2);
  const waveReceiveCents =
    currentReceiveCents !== null && waveFeeCents !== null
      ? currentReceiveCents - waveFeeCents
      : null;

  return (
    <form
      className={styles.payoutForm}
      onSubmit={(event) => {
        const values = new FormData(event.currentTarget);
        void onConfirm(
          event,
          operation.id,
          payoutMethod,
          String(values.get("payout_reference") ?? ""),
        );
      }}
    >
      <label className={styles.payoutMethodLabel}>Mode de remise
        <select
          onChange={(event) => setPayoutMethod(event.target.value === "wave" ? "wave" : "cash")}
          value={payoutMethod}
        >
          <option value="cash">Espèces</option>
          {waveAllowed ? <option value="wave">Wave · supplément 1 %</option> : null}
        </select>
      </label>
      {payoutMethod === "wave" ? (
        <>
          <label className={styles.payoutMethodLabel}>Référence de la transaction Wave
            <input autoComplete="off" maxLength={100} minLength={1} name="payout_reference" required />
          </label>
          <p className={styles.payoutMethodHint}>
            Envoyez {waveReceiveCents === null
              ? "le montant affiché diminué du supplément"
              : formatCents(waveReceiveCents, operation.destination_currency)} via Wave, puis saisissez sa référence.
            Supplément Wave déduit : {waveFeeCents === null
              ? "calcul indisponible"
              : formatCents(waveFeeCents, operation.destination_currency)}.
          </p>
        </>
      ) : null}
      <label className={styles.checkboxLabel}>
        <input required type="checkbox" />
        Identité vérifiée et {payoutMethod === "wave" ? "envoi Wave effectué" : "espèces remises"}
      </label>
      <button className={styles.primaryButton} disabled={submitting} type="submit">
        Enregistrer le retrait <ArrowRight size={17} />
      </button>
    </form>
  );
}

function AgentQrScanner({
  isOpen,
  onClose,
  onScan,
}: {
  isOpen: boolean;
  onClose: () => void;
  onScan: (reference: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const onCloseRef = useRef(onClose);
  const onScanRef = useRef(onScan);
  const [cameraError, setCameraError] = useState("");
  const [manualReference, setManualReference] = useState("");

  useEffect(() => {
    onCloseRef.current = onClose;
    onScanRef.current = onScan;
  }, [onClose, onScan]);

  const closeScanner = useCallback(() => {
    setCameraError("");
    setManualReference("");
    onCloseRef.current();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    void import("@zxing/browser")
      .then(({ BrowserQRCodeReader }) => {
        const video = videoRef.current;
        if (!active || !video) return undefined;
        const reader = new BrowserQRCodeReader();
        return reader.decodeFromVideoDevice(undefined, video, (result, _error, controls) => {
          if (!result || !active) return;
          active = false;
          controls.stop();
          onScanRef.current(result.getText());
          closeScanner();
        });
      })
      .then((controls) => {
        if (!controls) return;
        if (active) controlsRef.current = controls;
        else controls.stop();
      })
      .catch((error: unknown) => {
        if (!active) return;
        setCameraError(error instanceof Error && error.name === "NotAllowedError"
          ? "Autorisez l’accès à la caméra, ou saisissez le numéro du reçu ci-dessous."
          : "La caméra est indisponible. Vous pouvez saisir le numéro du reçu ci-dessous.");
      });

    return () => {
      active = false;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [closeScanner, isOpen]);

  function submitManualReference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reference = manualReference.trim();
    if (!reference) return;
    onScanRef.current(reference);
    closeScanner();
  }

  return (
    <dialog
      aria-labelledby="agent-qr-title"
      className={styles.qrScannerDialog}
      onCancel={(event) => {
        event.preventDefault();
        closeScanner();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeScanner();
      }}
      ref={dialogRef}
    >
      <div className={styles.qrScannerHeader}>
        <div><p>PAIEMENT SÉCURISÉ</p><h2 id="agent-qr-title">Scanner le reçu</h2></div>
        <button aria-label="Fermer le scanner QR" className={styles.qrScannerClose} onClick={closeScanner} type="button">
          <X size={20} />
        </button>
      </div>
      <video aria-label="Aperçu de la caméra pour scanner le QR" autoPlay className={styles.qrScannerVideo} muted playsInline ref={videoRef} />
      <p className={styles.qrScannerHint}>Placez le QR du reçu dans le cadre. Le scan ne remplace pas la vérification de la pièce d’identité.</p>
      {cameraError ? <p className={styles.qrScannerError} role="status">{cameraError}</p> : null}
      <form className={styles.qrManualForm} onSubmit={submitManualReference}>
        <label htmlFor="manual-receipt-reference">Ou saisir le numéro du reçu</label>
        <input
          autoComplete="off"
          id="manual-receipt-reference"
          maxLength={100}
          onChange={(event) => setManualReference(event.target.value)}
          placeholder="TT-…"
          required
          value={manualReference}
        />
        <button className={styles.secondaryButton} type="submit">Rechercher le reçu</button>
      </form>
    </dialog>
  );
}

function ClientWorkspace({
  error,
  feeRules,
  loading,
  notice,
  onNavigate,
  onSignOut,
  operations,
  page,
  pendingByCurrency,
  user,
}: {
  error: string;
  feeRules: FeeRule[];
  loading: boolean;
  notice: string;
  onNavigate: (page: ClientPage) => void;
  onSignOut: () => void;
  operations: TransferOperation[];
  page: WorkspacePage;
  pendingByCurrency: Record<CurrencyCode, bigint>;
  user: WorkspaceUser;
}) {
  const [selectedReceiptId, setSelectedReceiptId] = useState("");
  const [generatedQr, setGeneratedQr] = useState<{ reference: string; dataUrl: string } | null>(null);
  const [qrErrorReference, setQrErrorReference] = useState("");
  const [showPendingAmounts, setShowPendingAmounts] = useState(false);
  const pendingOperations = operations.filter((operation) => operation.status === "awaiting_payout");
  const activeReceipt = pendingOperations.find((operation) => operation.id === selectedReceiptId) ?? pendingOperations[0];
  const qrReference = activeReceipt?.qr_reference ?? "";
  const navigation = [
    { id: "overview", label: "Accueil", icon: Home },
    { id: "transfers", label: "Historique", icon: Clock3 },
    { id: "pricing", label: "Tarifs", icon: BadgePercent },
    { id: "security", label: "Sécurité", icon: ShieldCheck },
  ] as const;
  const pageTitles: Partial<Record<WorkspacePage, string>> = {
    overview: "Accueil",
    transfers: "Historique des transferts",
    pricing: "Tarifs",
    security: "Sécurité du compte",
  };

  useEffect(() => {
    if (!qrReference) return;
    let active = true;
    QRCode.toDataURL(qrReference, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 220,
    })
      .then((dataUrl) => {
        if (active) setGeneratedQr({ reference: qrReference, dataUrl });
      })
      .catch(() => {
        if (active) setQrErrorReference(qrReference);
      });
    return () => {
      active = false;
    };
  }, [qrReference]);

  function showReceipt(operation: TransferOperation) {
    setSelectedReceiptId(operation.id);
    onNavigate("overview");
  }

  function scrollToReceipt() {
    document.getElementById("client-receipt-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  return (
    <main className={styles.clientWorkspace}>
      <aside className={styles.clientSidebar}>
        <div className={styles.clientBrand}>
          <span className={styles.clientBrandIcon}>T</span>
          <span><strong>T TRANSFERT</strong><small>Sénégal <ChevronRight size={11} /> Tchad</small></span>
          <span aria-label="Drapeau du Tchad" className="chadFlag" role="img"><i /><i /><i /></span>
        </div>
        <div className={styles.clientProfile}>
          <span className={styles.clientAvatar}>{initials}</span>
          <span><strong>{user.full_name}</strong><small>Compte bénéficiaire</small></span>
        </div>
        <p className={styles.clientNavLabel}>VOTRE ESPACE</p>
        <nav aria-label="Navigation du compte client" className={styles.clientNav}>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-current={page === item.id ? "page" : undefined}
                className={page === item.id ? styles.clientNavActive : ""}
                key={item.id}
                onClick={() => onNavigate(item.id)}
                type="button"
              >
                <Icon size={17} /> {item.label}
              </button>
            );
          })}
        </nav>
        <div className={styles.clientSidebarNote}>
          <ShieldCheck size={17} />
          <p>Vos transferts sont liés au numéro {user.phone}.</p>
        </div>
        <button className={styles.clientSignOut} onClick={onSignOut} type="button">
          <LogOut size={16} /> Déconnexion
        </button>
      </aside>

      <section className={styles.clientMain}>
        <header className={styles.clientMobileTopbar}>
          <span className={styles.clientMobileBrand}>
            <span className={styles.clientMobileBrandSeal}>T</span>
            <strong>T TRANSFERT</strong>
            <span aria-label="Drapeau du Tchad" className="chadFlag" role="img"><i /><i /><i /></span>
          </span>
          <button
            aria-label="Paramètres de sécurité"
            className={styles.clientMobileSettings}
            onClick={() => onNavigate("security")}
            type="button"
          >
            <Settings size={24} />
          </button>
        </header>
        <header className={styles.clientTopbar}>
          <div className={styles.clientBreadcrumb}>
            <span>Votre espace</span><ChevronRight size={15} /><strong>{pageTitles[page] ?? "Accueil"}</strong>
          </div>
          <div className={styles.clientTopbarMeta}>
            <span><Globe2 size={16} /> FR</span>
            <span className={styles.clientRoleBadge}>Bénéficiaire</span>
          </div>
        </header>
        <div className={styles.clientContent}>
          <div className={styles.clientBanner}>
            <ShieldCheck size={17} />
            <span>Consultez vos transferts entrants et présentez le reçu à l’agent lors du retrait.</span>
          </div>
          {error ? <p className={styles.alert} role="alert">{error}</p> : null}
          {notice ? <p className={styles.success} role="status">{notice}</p> : null}
          {loading ? <p className={styles.loading}>Chargement des données sécurisées…</p> : null}

          {page === "overview" ? (
            <div className={styles.clientDashboard}>
              <section className={styles.clientHero}>
                <div className={styles.clientHeroTop}>
                  <span><Building2 size={17} /> T TRANSFERT</span>
                  <span className={styles.clientHeroTag}>SN ↔ TD</span>
                </div>
                <div className={styles.clientHeroBody}>
                  <div className={styles.clientHeroCopy}>
                    <p className={styles.clientHeroEyebrow}>VOS TRANSFERTS EN ESPÈCES</p>
                    <h1>Retraits en attente</h1>
                  </div>
                  <div className={styles.clientHeroBalance}>
                    <div className={styles.clientBalanceHeading}>
                      <span>{pendingOperations.length} transfert(s) à retirer</span>
                      <button
                        aria-label={showPendingAmounts ? "Masquer les montants" : "Afficher les montants"}
                        aria-pressed={showPendingAmounts}
                        className={styles.clientAmountToggle}
                        onClick={() => setShowPendingAmounts((visible) => !visible)}
                        type="button"
                      >
                        {showPendingAmounts ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <div className={styles.clientHeroStats}>
                      <div><span>En attente · XAF</span><strong>{showPendingAmounts ? formatCents(pendingByCurrency.XAF, "XAF") : "••••••"}</strong></div>
                      <div><span>En attente · XOF</span><strong>{showPendingAmounts ? formatCents(pendingByCurrency.XOF, "XOF") : "••••••"}</strong></div>
                    </div>
                    <small className={styles.clientBalanceNote}>Estimations espèces, pas un solde. Sur Tchad → Sénégal, le retrait Wave réduit le montant de 1 %.</small>
                  </div>
                </div>
              </section>

              <section className={styles.clientReceiptCard} id="client-receipt-card">
                <div className={styles.clientQrBox}>
                  {activeReceipt?.qr_reference ? (
                    generatedQr?.reference === activeReceipt.qr_reference ? (
                      <Image
                        alt={`QR du reçu ${activeReceipt.receipt_number}`}
                        height={126}
                        src={generatedQr.dataUrl}
                        unoptimized
                        width={126}
                      />
                    ) : qrErrorReference === activeReceipt.qr_reference ? (
                      <div className={styles.qrUnavailable}><QrCode size={28} /><span>QR indisponible</span></div>
                    ) : (
                      <div className={styles.qrLoading}><QrCode size={28} /><span>Préparation du QR…</span></div>
                    )
                  ) : (
                    <div className={styles.qrLoading}><QrCode size={28} /><span>Aucun transfert en attente</span></div>
                  )}
                  {activeReceipt ? <small>QR DU REÇU</small> : null}
                </div>
                <div className={styles.clientReceiptInfo}>
                  <p className={styles.clientReceiptEyebrow}>VOTRE REÇU DE TRANSFERT</p>
                  {activeReceipt ? (
                    <>
                      <h2>Présentez votre reçu au point de retrait.</h2>
                      <p>{activeReceipt.destination_point.name} · {activeReceipt.destination_point.city}</p>
                      <div className={styles.clientReceiptMeta}>
                        <span>Référence<strong>{activeReceipt.receipt_number}</strong></span>
                        <span>À retirer<strong>{formatAmount(activeReceipt.amount_to_receive, activeReceipt.destination_currency)}</strong></span>
                      </div>
                      <small className={styles.clientQrNote}>Pièce d’identité obligatoire au retrait. Ce QR ne la remplace pas.</small>
                      <button className={styles.clientTextButton} onClick={() => onNavigate("transfers")} type="button">
                        Voir tous mes transferts <ArrowRight size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <h2>Vous n’avez pas de retrait en attente.</h2>
                      <p>Les nouveaux transferts associés à votre numéro apparaîtront ici.</p>
                      <button className={styles.clientTextButton} onClick={() => onNavigate("transfers")} type="button">
                        Consulter l’historique <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                </div>
              </section>

              <div className={styles.clientQuickActions}>
                <button onClick={scrollToReceipt} type="button">
                  <span className={styles.quickIcon}><QrCode size={19} /></span><strong>Mon reçu</strong><small>Afficher le QR</small>
                </button>
                <button onClick={() => onNavigate("transfers")} type="button">
                  <span className={styles.quickIcon}><Clock3 size={19} /></span><strong>Transferts</strong><small>Voir l’historique</small>
                </button>
                <button onClick={() => onNavigate("pricing")} type="button">
                  <span className={styles.quickIcon}><BadgePercent size={19} /></span><strong>Tarifs</strong><small>Consulter les frais</small>
                </button>
                <button onClick={() => onNavigate("security")} type="button">
                  <span className={styles.quickIcon}><ShieldCheck size={19} /></span><strong>Sécurité</strong><small>Conseils du compte</small>
                </button>
              </div>

              {pendingOperations.length > 1 ? (
                <section className={styles.clientRecent}>
                  <div className={styles.clientSectionHeading}>
                    <div><p>À RETIRER</p><h2>Autres transferts en attente</h2></div>
                    <button className={styles.clientTextButton} onClick={() => onNavigate("transfers")} type="button">Tout voir <ArrowRight size={16} /></button>
                  </div>
                  <div className={styles.clientPendingChoices}>
                    {pendingOperations.slice(0, 5).map((operation) => (
                      <button
                        aria-pressed={activeReceipt?.id === operation.id}
                        className={activeReceipt?.id === operation.id ? styles.clientPendingActive : ""}
                        key={operation.id}
                        onClick={() => setSelectedReceiptId(operation.id)}
                        type="button"
                      >
                        <span>{operation.receipt_number}</span>
                        <strong>{formatAmount(operation.amount_to_receive, operation.destination_currency)}</strong>
                        <small>{operation.destination_point.city}</small>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}

          {page === "transfers" ? (
            <section className={styles.clientPagePanel}>
              <div className={styles.clientSectionHeading}>
                <div><p>VOTRE ACTIVITÉ</p><h1>Historique des transferts</h1></div>
                <span className={styles.clientCountBadge}>{operations.length} transfert(s)</span>
              </div>
              <OperationList
                clientView
                onShowQr={showReceipt}
                operations={operations}
              />
            </section>
          ) : null}

          {page === "pricing" ? (
            <section className={styles.clientPagePanel}>
              <div className={styles.clientSectionHeading}>
                <div><p>INFORMATIONS DE TRANSFERT</p><h1>Tarifs des trajets</h1></div>
              </div>
              <p className={styles.clientIntro}>
                L’expéditeur peut régler les frais au dépôt ou les laisser déduire à destination. Sur le trajet Tchad → Sénégal, un retrait Wave ajoute 1 % déduit du montant remis; le paiement Wave est effectué hors de l’application.
              </p>
              {feeRules.length ? (
                <div className={styles.clientFeeGrid}>
                  {feeRules.map((rule) => (
                    <article className={styles.clientFeeCard} key={`${rule.source_country}-${rule.destination_country}`}>
                      <span className={styles.quickIcon}><BadgePercent size={19} /></span>
                      <p>{countryName(rule.source_country)} <ArrowRight size={14} /> {countryName(rule.destination_country)}</p>
                      <strong>{rule.fee_percent} %</strong>
                      <span>frais réglés au dépôt ou déduits à destination</span>
                      {rule.source_country === "TD" && rule.destination_country === "SN" ? (
                        <small>Wave au retrait : supplément de 1 % déduit du montant remis.</small>
                      ) : null}
                      <small>
                        {rule.exchange_rate
                          ? `1 ${currencyForCountry(rule.source_country)} = ${rule.exchange_rate} ${currencyForCountry(rule.destination_country)}`
                          : "Taux de change non configuré"}
                      </small>
                    </article>
                  ))}
                </div>
              ) : <p className={styles.muted}>Les tarifs ne sont pas encore configurés.</p>}
            </section>
          ) : null}

          {page === "security" ? (
            <section className={styles.clientPagePanel}>
              <div className={styles.clientSectionHeading}>
                <div><p>PROTECTION DU COMPTE</p><h1>Sécurité</h1></div>
              </div>
              <div className={styles.clientSecurityCard}>
                <ShieldCheck size={24} />
                <div><strong>Votre compte</strong><p>{user.full_name}<br />{user.phone}</p></div>
              </div>
              <div className={styles.clientSecurityNotice}>
                <strong>Au moment du retrait</strong>
                <p>Présentez votre pièce d’identité à l’agent. Le QR affiche une référence de reçu et ne remplace pas le contrôle d’identité.</p>
                <p>Les comptes clients créés manuellement pour les tests ne sont pas vérifiés par SMS. Ne partagez pas votre reçu avec une personne inconnue.</p>
              </div>
            </section>
          ) : null}
        </div>
        <nav aria-label="Navigation principale du compte" className={styles.clientBottomNav}>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-current={page === item.id ? "page" : undefined}
                className={page === item.id ? styles.clientBottomNavActive : ""}
                key={item.id}
                onClick={() => onNavigate(item.id)}
                type="button"
              >
                <Icon size={21} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </section>
    </main>
  );
}

function OperationList({
  operations,
  clientView = false,
  onShowQr,
}: {
  operations: TransferOperation[];
  clientView?: boolean;
  onShowQr?: (operation: TransferOperation) => void;
}) {
  if (!operations.length) return <p className={styles.muted}>Aucun transfert n’est disponible pour le moment.</p>;
  return (
    <div className={styles.operationList}>
      {operations.map((operation) => (
        <article className={styles.operationCard} key={operation.id}>
          <OperationDetails clientView={clientView} operation={operation} />
          {clientView && operation.status === "awaiting_payout" && onShowQr ? (
            <button className={styles.clientTextButton} onClick={() => onShowQr(operation)} type="button">
              <QrCode size={16} /> Voir le QR du reçu
            </button>
          ) : null}
          {clientView && operation.status === "paid" ? (
            <ReceiptDownloadButton
              endpoint={`/api/client/transfers/${encodeURIComponent(operation.id)}/receipt`}
              label="Télécharger le reçu de paiement"
            />
          ) : null}
        </article>
      ))}
    </div>
  );
}

function OperationDetails({ operation, clientView = false }: { operation: TransferOperation; clientView?: boolean }) {
  return (
    <div className={styles.operationDetails}>
      <div className={styles.operationHeading}>
        <div><strong>{operation.receipt_number}</strong><span>{new Date(operation.created_at).toLocaleString("fr-FR")}</span></div>
        <span className={operation.status === "paid" ? styles.statusActive : styles.statusBadge}>{operationStatus(operation.status)}</span>
      </div>
      <p className={styles.route}>{operation.source_point.city} → {operation.destination_point.city}</p>
      {clientView ? <p className={styles.people}>Expéditeur : {operation.sender_name}</p> : (
        <p className={styles.people}>{operation.sender_name} → {operation.recipient_name}</p>
      )}
      <div className={styles.amountGrid}>
        <div><span>Montant du transfert</span><strong>{formatAmount(operation.amount_sent, operation.source_currency)}</strong></div>
        <div><span>Frais ({operation.fee_percent} %)</span><strong>{formatAmount(operation.fee_amount, operation.source_currency)}</strong></div>
        <div><span>À remettre</span><strong>{formatAmount(operation.amount_to_receive, operation.destination_currency)}</strong></div>
      </div>
      <p className={styles.people}>
        {operation.sender_pays_fee ? "Frais réglés par l’expéditeur au dépôt." : "Frais déduits à destination."}
      </p>
      {operation.status === "awaiting_payout"
        && operation.source_country === "TD"
        && operation.destination_country === "SN" ? (
          <p className={styles.people}>Si le bénéficiaire choisit Wave au retrait, le supplément de 1 % sera déduit du montant remis.</p>
        ) : null}
      {operation.payout_method ? (
        <p className={styles.people}>
          Remise : {operation.payout_method === "wave" ? "Wave" : "espèces"}
          {operation.payout_fee_amount !== "0.00"
            ? ` · supplément Wave ${formatAmount(operation.payout_fee_amount, operation.destination_currency)}`
            : ""}
          {operation.payout_reference ? ` · référence ${operation.payout_reference}` : ""}
        </p>
      ) : null}
    </div>
  );
}

function ReceiptDownloadButton({ endpoint, label }: { endpoint: string; label: string }) {
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadReceipt() {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch(endpoint);
      await ensureSuccess(response, "Chargement du reçu impossible.");
      const loadedReceipt: TransferReceipt = await response.json();
      setReceipt(loadedReceipt);
    } catch (receiptError: unknown) {
      setError(receiptError instanceof Error ? receiptError.message : "Chargement du reçu impossible.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button className={styles.receiptDownloadButton} disabled={loading} onClick={() => void loadReceipt()} type="button">
        <Download size={16} /> {loading ? "Préparation du reçu…" : label}
      </button>
      {error ? <p className={styles.alert} role="alert">{error}</p> : null}
      {receipt ? <ThermalReceiptPreview onClose={() => setReceipt(null)} receipt={receipt} /> : null}
    </>
  );
}

function ThermalReceiptPreview({
  receipt,
  onClose,
}: {
  receipt: TransferReceipt;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (receipt.status !== "awaiting_payout" || !receipt.qr_reference) return;
    let active = true;
    QRCode.toDataURL(receipt.qr_reference, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 240,
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrError("Le QR du reçu n’a pas pu être préparé.");
      });
    return () => {
      active = false;
    };
  }, [receipt.qr_reference, receipt.status]);

  const qrPending =
    receipt.status === "awaiting_payout" && Boolean(receipt.qr_reference) && !qrDataUrl && !qrError;

  return (
    <dialog
      aria-labelledby="thermal-receipt-title"
      className={styles.receiptDialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={dialogRef}
    >
      <div className={styles.receiptActions}>
        <p>Format ticket thermique · largeur 80 mm</p>
        <button className={styles.primaryButton} disabled={qrPending} onClick={() => window.print()} type="button">
          <Printer size={17} /> {qrPending ? "Préparation du QR…" : "Imprimer ou enregistrer en PDF"}
        </button>
        <small>Dans la fenêtre d’impression, choisissez une imprimante thermique 80 mm ou « Enregistrer au format PDF ».</small>
        <button className={styles.clientTextButton} onClick={onClose} type="button">Fermer l’aperçu</button>
      </div>
      <article className={styles.thermalReceipt}>
        <header className={styles.thermalBrand}>
          <span className={styles.thermalBrandSeal}>T</span>
          <div><strong>T TRANSFERT</strong><small>SÉNÉGAL · TCHAD</small></div>
        </header>
        <h2 id="thermal-receipt-title" className={styles.thermalReceiptTitle}>
          {receipt.status === "paid" ? "REÇU DE PAIEMENT" : "REÇU DE DÉPÔT"}
        </h2>
        <p className={styles.thermalReceiptReference}>N° {receipt.receipt_number}</p>
        <div className={styles.thermalDivider} />
        <p className={styles.thermalReceiptDate}>Dépôt : {new Date(receipt.created_at).toLocaleString("fr-FR")}</p>
        {receipt.paid_at ? <p className={styles.thermalReceiptDate}>Paiement : {new Date(receipt.paid_at).toLocaleString("fr-FR")}</p> : null}
        <div className={styles.thermalDivider} />
        <section className={styles.thermalReceiptSection}>
          <h3>EXPÉDITEUR</h3>
          <p>{receipt.sender_name}</p>
          <p>{receipt.sender_phone || "Téléphone non renseigné"}</p>
        </section>
        <section className={styles.thermalReceiptSection}>
          <h3>BÉNÉFICIAIRE</h3>
          <p>{receipt.recipient_name}</p>
          <p>{receipt.recipient_phone || "Téléphone non renseigné"}</p>
        </section>
        <div className={styles.thermalDivider} />
        <section className={styles.thermalReceiptSection}>
          <h3>TRAJET</h3>
          <p>{receipt.source_point.name} · {receipt.source_point.city} ({countryName(receipt.source_country)})</p>
          <p>vers</p>
          <p>{receipt.destination_point.name} · {receipt.destination_point.city} ({countryName(receipt.destination_country)})</p>
        </section>
        <div className={styles.thermalDivider} />
        <div className={styles.thermalAmountRow}>
          <span>Montant du transfert</span>
          <strong>{formatAmount(receipt.amount_sent, receipt.source_currency)}</strong>
        </div>
        <div className={styles.thermalAmountRow}>
          <span>Frais ({receipt.fee_percent} %)</span>
          <strong>{formatAmount(receipt.fee_amount, receipt.source_currency)}</strong>
        </div>
        <div className={styles.thermalAmountTotal}>
          <span>Montant à remettre</span>
          <strong>{formatAmount(receipt.amount_to_receive, receipt.destination_currency)}</strong>
        </div>
        <p className={styles.thermalReceiptDate}>
          Frais de transfert : {formatAmount(receipt.fee_amount, receipt.source_currency)} · {receipt.sender_pays_fee
            ? "payés par l’expéditeur"
            : "déduits à destination"}
        </p>
        {receipt.payout_method ? (
          <>
            <p className={styles.thermalReceiptDate}>
              Mode de remise : {receipt.payout_method === "wave" ? "Wave" : "espèces"}
            </p>
            {receipt.payout_fee_amount !== "0.00" ? (
              <p className={styles.thermalReceiptDate}>
                Supplément Wave : {formatAmount(receipt.payout_fee_amount, receipt.destination_currency)}
              </p>
            ) : null}
            {receipt.payout_reference ? (
              <p className={styles.thermalReceiptDate}>Référence Wave : {receipt.payout_reference}</p>
            ) : null}
          </>
        ) : null}
        <p className={styles.thermalReceiptStatus}>Statut : {operationStatus(receipt.status)}</p>
        {qrDataUrl ? (
          <div className={styles.thermalReceiptQr}>
            <Image alt="QR à présenter au point de retrait" height={120} src={qrDataUrl} unoptimized width={120} />
            <small>Référence de retrait · pièce d’identité obligatoire</small>
          </div>
        ) : null}
        {qrError ? <p className={styles.thermalReceiptQrError}>{qrError}</p> : null}
        <footer className={styles.thermalReceiptFooter}>
          <p>Merci d’avoir choisi T Transfert.</p>
          <small>Conservez ce reçu comme preuve de l’opération.</small>
        </footer>
      </article>
    </dialog>
  );
}
