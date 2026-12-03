"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowRight,
  ArrowLeftRight,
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
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UsersRound,
  UserRound,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import type { IScannerControls } from "@zxing/browser";
import { apiFetch } from "@/lib/api";
import type { Locale } from "@/lib/types";
import styles from "@/styles/auth-workspace.module.css";

type UserRole = "admin" | "agent" | "client";
const PUBLIC_APP_URL = "https://t-transfert.fisafigroupe.com";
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
type WorkspacePage = "dashboard" | "overview" | "accounts" | "clients" | "points" | "agents" | "pricing" | "operations" | "payouts" | "admin-operations" | "agent-operations" | "agent-paid" | "agent-points" | "cash-session" | "financial-reports" | "transfers" | "security";
type ClientPage = "overview" | "transfers" | "pricing" | "security";
type CountryCode = "SN" | "TD";
type CurrencyCode = "XOF" | "XAF";
const EMPTY_POINTS: PointSummary[] = [];
type PointSummary = {
  id: string;
  name: string;
  city: string;
  country_code: CountryCode;
  active: boolean;
};
type AdminPointSummary = PointSummary & {
  active_cash_session: CashSession | null;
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
type AdminDashboardStats = {
  clients: number;
  agents: number;
  active_points: number;
  active_assignments: number;
  total_operations: number;
  awaiting_payout: number;
  paid_operations: number;
  cancelled_operations: number;
  last_seven_days: { day: string; total: number; paid: number }[];
};
type AgentDashboardStats = {
  assigned_points: number;
  total_operations: number;
  awaiting_payout: number;
  paid_operations: number;
  cancelled_operations: number;
  last_seven_days: { day: string; total: number; paid: number }[];
};
type TransferOperation = {
  id: string;
  direction?: "sent" | "received";
  timeline?: ClientTransferTimelineEvent[];
  receipt_number: string;
  sender_name: string;
  recipient_name: string;
  recipient_phone?: string | null;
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
  status: "awaiting_payout" | "paid" | "cancelled" | "cancelled_pending_refund" | "cancelled_refunded";
  created_at: string;
  paid_at: string | null;
  qr_reference: string | null;
  refund_amount: string | null;
  refunded_by: AdminOperationActor | null;
  refunded_at: string | null;
};
type ClientTransferTimelineEvent = {
  event_type: "deposit_recorded" | "payout_confirmed" | "operation_cancelled" | "refund_confirmed";
  created_at: string;
};
type AdminOperationActor = {
  id: string;
  full_name: string;
  phone: string;
};
type AdminOperationEvent = {
  event_type: string;
  reason: string | null;
  created_at: string;
  actor: AdminOperationActor;
};
type AdminTransferOperation = TransferOperation & {
  sender_phone: string | null;
  recipient_phone: string | null;
  recorded_by: AdminOperationActor;
  paid_by: AdminOperationActor | null;
  cancelled_by: AdminOperationActor | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  events: AdminOperationEvent[];
};
type CashClosingAdjustment = {
  id: string;
  direction: "in" | "out";
  amount: string;
  reason: string;
  created_at: string;
};
type CashClosing = {
  id: string;
  point: PointSummary;
  business_date: string;
  currency: CurrencyCode;
  opening_balance: string;
  cash_deposits: string;
  cash_payouts: string;
  adjustment_total: string;
  theoretical_balance: string;
  counted_balance: string;
  variance: string;
  closed_by: AdminOperationActor;
  closed_at: string;
  adjustments: CashClosingAdjustment[];
};
type CashSession = {
  id: string;
  point: PointSummary;
  currency: CurrencyCode;
  opened_by: AdminOperationActor;
  opened_at: string;
  opening_balance: string;
  opening_expected_balance: string | null;
  opening_variance: string;
  closed_by: AdminOperationActor | null;
  closed_at: string | null;
  cash_deposits: string;
  cash_payouts: string;
  adjustment_total: string | null;
  theoretical_balance: string | null;
  counted_balance: string | null;
  variance: string | null;
  adjustments: CashClosingAdjustment[];
};
type CashSessionStatus = {
  active_session: CashSession | null;
  last_closed_session: CashSession | null;
  history: CashSession[];
};
type CashSessionPreview = {
  cash_deposits: string;
  cash_payouts: string;
  adjustment_total: string;
  theoretical_balance: string;
  currency: CurrencyCode;
};
type AdminFinancialReport = {
  start_date: string;
  end_date: string;
  operations: {
    point_id: string;
    point_name: string;
    city: string;
    currency: CurrencyCode;
    agent_id: string;
    agent_name: string;
    operations: number;
    paid: number;
    pending: number;
    cancelled: number;
    refunded: number;
    cash_collected: string;
    fees: string;
  }[];
  payouts: {
    point_id: string;
    point_name: string;
    city: string;
    currency: CurrencyCode;
    agent_id: string;
    agent_name: string;
    payout_method: PayoutMethod;
    operations: number;
    paid_amount: string;
  }[];
  cash_closings: CashClosing[];
  cash_sessions: CashSession[];
};
type AuditEvent = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor: AdminOperationActor;
};
type CashAlert = {
  id: string;
  type: "open_session" | "opening_variance" | "closing_variance";
  point: PointSummary;
  currency: CurrencyCode;
  opened_by: AdminOperationActor;
  opened_at: string;
  closed_at: string | null;
  amount: string | null;
  threshold: string | null;
  elapsed_hours: number | null;
};
type CashAlertSettings = {
  variance_threshold_xof: string;
  variance_threshold_xaf: string;
  open_session_hours: number;
  updated_at: string | null;
  updated_by: AdminOperationActor | null;
};
type CashAlertsResponse = {
  settings: CashAlertSettings;
  alerts: CashAlert[];
};
type ClientOperationsResponse = {
  items: TransferOperation[];
  total: number;
  limit: number;
  offset: number;
};
type AdminOperationReportContext = {
  description?: string;
  source_point_id?: string;
  destination_point_id?: string;
  recorded_by?: string;
  paid_by?: string;
  created_start_date?: string;
  created_end_date?: string;
  paid_start_date?: string;
  paid_end_date?: string;
};
type DepositRequestPayload = {
  sender_name: string;
  sender_phone: string | null;
  recipient_name: string;
  recipient_phone: string;
  amount_sent: string;
  sender_pays_fee: boolean;
  source_point_id: string;
  destination_point_id: string;
};
type PendingDepositRequest = {
  key: string;
  payload: DepositRequestPayload;
};

function getWhatsAppInviteUrl(
  recipientName: string,
  recipientPhone: string,
  qrReference: string,
  locale: Locale,
): string {
  const phone = recipientPhone.replace(/\D/g, "");
  const inviteUrl = new URL(
    `/${locale}/invite/${encodeURIComponent(qrReference)}`,
    PUBLIC_APP_URL,
  ).toString();
  const message = locale === "fr"
    ? `Bonjour ${recipientName}, vous avez un transfert T Transfert à recevoir.\n\n` +
      `Consultez les détails et votre code de présentation :\n${inviteUrl}\n\n` +
      "Vous pouvez ouvrir ce lien même sans compte. " +
      "Souhaitez-vous recevoir les fonds en espèces au point de service ou sur Wave ? " +
      "Répondez à ce message pour nous indiquer votre choix. Pour les espèces, présentez le code et une pièce d’identité."
    : `Hello ${recipientName}, you have a T Transfert payment to receive.\n\n` +
      `View the details and your presentation code:\n${inviteUrl}\n\n` +
      "You can open this link without an account. " +
      "Would you like to receive the funds in cash at a service point or through Wave? " +
      "Reply to this message with your choice. For cash, show the code and your ID.";
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
type AdminOperationsResponse = {
  items: AdminTransferOperation[];
  total: number;
  limit: number;
  offset: number;
};
type AdminOperationStatusFilter = "all" | TransferOperation["status"];
type AgentOperationsResponse = {
  items: TransferOperation[];
  total: number;
  limit: number;
  offset: number;
};
type AgentOperationStatusFilter = "all" | TransferOperation["status"];
const OPERATIONS_PAGE_SIZE = 25;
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

async function fetchAdminReportData(
  startDate: string,
  endDate: string,
  pointId: string,
  agentId: string,
) {
  const parameters = new URLSearchParams({ start_date: startDate, end_date: endDate });
  if (pointId) parameters.set("point_id", pointId);
  if (agentId) parameters.set("agent_id", agentId);
  return fetchJson<AdminFinancialReport>(
    `/api/admin/financial-report?${parameters.toString()}`,
    "Chargement du rapport financier impossible.",
  );
}

function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const updateStatus = () => setOnline(navigator.onLine);
    updateStatus();
    window.addEventListener("online", updateStatus);
    window.addEventListener("offline", updateStatus);
    return () => {
      window.removeEventListener("online", updateStatus);
      window.removeEventListener("offline", updateStatus);
    };
  }, []);

  return online;
}

function formatAmount(value: string, currency: CurrencyCode): string {
  const cents = parseScaledDecimal(value, 2);
  if (cents === null) throw new Error("Montant reçu invalide.");
  return formatCents(cents, currency);
}

function parseScaledDecimal(value: string, scale: number): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(value.trim());
  if (!match || (match[3]?.length ?? 0) > scale) return null;
  const fraction = (match[3] ?? "").padEnd(scale, "0");
  return BigInt(`${match[1]}${match[2]}${fraction}`);
}

function formatCents(cents: bigint, currency: CurrencyCode | "FCFA"): string {
  const hundred = BigInt(100);
  const negative = cents < BigInt(0);
  const absoluteCents = negative ? -cents : cents;
  const whole = (absoluteCents / hundred).toLocaleString("fr-FR");
  const fraction = (absoluteCents % hundred).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole},${fraction} ${currency}`;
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

function formatDayLabel(day: string): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short" })
    .format(new Date(`${day}T12:00:00`))
    .replace(".", "");
}

function countryName(code: CountryCode): string {
  return code === "SN" ? "Sénégal" : "Tchad";
}

const phoneCountryDetails: Record<CountryCode, { callingCode: string; nationalDigits: number; placeholder: string }> = {
  SN: { callingCode: "+221", nationalDigits: 9, placeholder: "77 000 00 00" },
  TD: { callingCode: "+235", nationalDigits: 8, placeholder: "66 00 00 00" },
};

function internationalPhoneNumber(value: string, country: CountryCode): string {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) return compact;

  const digits = compact.replace(/\D/g, "");
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;

  const callingCodeDigits = phoneCountryDetails[country].callingCode.slice(1);
  if (digits.startsWith(callingCodeDigits) && digits.length > phoneCountryDetails[country].nationalDigits) {
    return `+${digits}`;
  }
  return `${phoneCountryDetails[country].callingCode}${digits}`;
}

function currencyForCountry(code: CountryCode): CurrencyCode {
  return code === "SN" ? "XOF" : "XAF";
}

function operationStatus(status: TransferOperation["status"]): string {
  if (status === "awaiting_payout") return "En attente de retrait";
  if (status === "paid") return "Payé";
  if (status === "cancelled_pending_refund") return "Annulé · remboursement en attente";
  if (status === "cancelled_refunded") return "Annulé · remboursé";
  return "Annulé";
}

function receiptActionLabel(status: TransferOperation["status"]): string {
  if (status === "paid") return "Générer le reçu de paiement";
  if (status.startsWith("cancelled")) return "Générer le reçu du transfert annulé";
  return "Générer le reçu de dépôt";
}

function agentStatusFilter(value: string): AgentOperationStatusFilter {
  if (value === "awaiting_payout" || value === "paid" || value === "cancelled") return value;
  return "all";
}

function operationEventLabel(eventType: string): string {
  if (eventType === "deposit_recorded") return "Dépôt enregistré";
  if (eventType === "payout_confirmed") return "Retrait confirmé";
  return eventType.replace(/_/g, " ");
}

type FeedbackNotification = {
  id: number;
  kind: "success" | "error";
  message: string;
};

function useFeedbackNotification(error: string, success: string) {
  const [notification, setNotification] = useState<FeedbackNotification | null>(null);
  const notificationSequence = useRef(0);

  useEffect(() => {
    const message = error || success;
    const id = message ? ++notificationSequence.current : null;
    const kind = error ? "error" : "success";
    let dismissTimeout: number | undefined;
    const showTimeout = window.setTimeout(() => {
      if (!message || id === null) {
        setNotification(null);
        return;
      }

      setNotification({ id, kind, message });
      dismissTimeout = window.setTimeout(
        () => setNotification((current) => current?.id === id ? null : current),
        kind === "success" ? 4500 : 6500,
      );
    }, 0);
    return () => {
      window.clearTimeout(showTimeout);
      if (dismissTimeout !== undefined) window.clearTimeout(dismissTimeout);
    };
  }, [error, success]);

  return { notification, dismiss: () => setNotification(null) };
}

function FeedbackNotificationView({
  notification,
  onDismiss,
}: {
  notification: FeedbackNotification | null;
  onDismiss: () => void;
}) {
  if (!notification) return null;
  const isSuccess = notification.kind === "success";

  return (
    <div
      aria-atomic="true"
      aria-live={isSuccess ? "polite" : "assertive"}
      className={`${styles.feedbackToast} ${isSuccess ? styles.feedbackToastSuccess : styles.feedbackToastError}`}
      role={isSuccess ? "status" : "alert"}
    >
      <span className={styles.feedbackToastIcon}>
        {isSuccess ? <ShieldCheck size={19} /> : <X size={19} />}
      </span>
      <p>{notification.message}</p>
      <button aria-label="Fermer la notification" onClick={onDismiss} type="button">
        <X size={17} />
      </button>
    </div>
  );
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
      initialLocale={initialLocale}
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
      setError(submitError instanceof Error ? submitError.message : "Connexion impossible.");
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

function SecureWorkspace({
  user,
  csrfToken,
  initialLocale,
  onSignedOut,
}: {
  user: WorkspaceUser;
  csrfToken: string;
  initialLocale: Locale;
  onSignedOut: () => void;
}) {
  const online = useOnlineStatus();
  const isAdmin = user.role === "admin";
  const [page, setPage] = useState<WorkspacePage>(
    isAdmin ? "dashboard" : user.role === "agent" ? "dashboard" : "overview",
  );
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [points, setPoints] = useState<AdminPointSummary[]>([]);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [assignments, setAssignments] = useState<AgentAssignment[]>([]);
  const [feeRules, setFeeRules] = useState<FeeRule[]>([]);
  const [agentPoints, setAgentPoints] = useState<AgentPoints | null>(null);
  const [operations, setOperations] = useState<TransferOperation[]>([]);
  const [adminStats, setAdminStats] = useState<AdminDashboardStats | null>(null);
  const [agentStats, setAgentStats] = useState<AgentDashboardStats | null>(null);
  const [adminOperations, setAdminOperations] = useState<AdminTransferOperation[]>([]);
  const [adminOperationsTotal, setAdminOperationsTotal] = useState(0);
  const [adminOperationsOffset, setAdminOperationsOffset] = useState(0);
  const [adminOperationsLoading, setAdminOperationsLoading] = useState(false);
  const [adminOperationSearch, setAdminOperationSearch] = useState("");
  const [adminOperationStatus, setAdminOperationStatus] = useState<AdminOperationStatusFilter>("all");
  const [adminOperationReportContext, setAdminOperationReportContext] = useState<AdminOperationReportContext | null>(null);
  const [agentHistoryOperations, setAgentHistoryOperations] = useState<TransferOperation[]>([]);
  const [agentHistoryTotal, setAgentHistoryTotal] = useState(0);
  const [agentHistoryOffset, setAgentHistoryOffset] = useState(0);
  const [agentHistoryLoading, setAgentHistoryLoading] = useState(false);
  const [agentHistorySearch, setAgentHistorySearch] = useState("");
  const [agentHistoryStatus, setAgentHistoryStatus] = useState<AgentOperationStatusFilter>("all");
  const adminOperationsRequestId = useRef(0);
  const agentHistoryRequestId = useRef(0);
  const [teamPhoneCountry, setTeamPhoneCountry] = useState<CountryCode>("SN");
  const [clientPhoneCountry, setClientPhoneCountry] = useState<CountryCode>("TD");
  const [depositReceiptId, setDepositReceiptId] = useState<string | null>(null);
  const [depositWhatsAppUrl, setDepositWhatsAppUrl] = useState<string | null>(null);
  const [scannedOperation, setScannedOperation] = useState<TransferOperation | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrLookupError, setQrLookupError] = useState("");
  const [qrLookupLoading, setQrLookupLoading] = useState(false);
  const [depositKey, setDepositKey] = useState("");
  const [pendingDeposit, setPendingDeposit] = useState<PendingDepositRequest | null>(null);
  const depositFormRef = useRef<HTMLFormElement>(null);
  const [senderPhoneCountry, setSenderPhoneCountry] = useState<CountryCode>("TD");
  const [recipientPhoneCountry, setRecipientPhoneCountry] = useState<CountryCode>("SN");
  const [selectedSourcePointId, setSelectedSourcePointId] = useState("");
  const [selectedDestinationPointId, setSelectedDestinationPointId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [senderPaysFee, setSenderPaysFee] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [payoutSearch, setPayoutSearch] = useState("");
  const [recentOperationsOpen, setRecentOperationsOpen] = useState(false);
  const { notification, dismiss } = useFeedbackNotification(qrLookupError || error, notice);

  const navigation: { id: WorkspacePage; label: string; icon: typeof Home }[] = user.role === "admin"
    ? [
        { id: "dashboard", label: "Vue d’ensemble", icon: LayoutDashboard },
        { id: "admin-operations", label: "Transferts", icon: ReceiptText },
        { id: "clients", label: "Clients", icon: UsersRound },
        { id: "accounts", label: "Comptes équipe", icon: UserRound },
        { id: "points", label: "Points de vente", icon: MapPin },
        { id: "agents", label: "Affectations", icon: UsersRound },
        { id: "pricing", label: "Frais et taux", icon: BadgePercent },
        { id: "financial-reports", label: "Rapports et caisse", icon: TrendingUp },
      ]
    : user.role === "agent"
      ? [
          { id: "dashboard", label: "Vue d’ensemble", icon: LayoutDashboard },
          { id: "operations", label: "Nouveau dépôt", icon: Plus },
          { id: "payouts", label: "Retraits", icon: ReceiptText },
          { id: "cash-session", label: "Session de caisse", icon: Building2 },
        ]
      : [
          { id: "overview", label: "Mon espace", icon: Home },
          { id: "transfers", label: "Mes transferts", icon: ReceiptText },
          { id: "pricing", label: "Tarifs", icon: BadgePercent },
          { id: "security", label: "Sécurité", icon: ShieldCheck },
        ];

  useEffect(() => {
    let active = true;

    async function loadWorkspace() {
      try {
        if (user.role === "admin") {
          const [loadedPoints, loadedAgents, loadedClients, loadedAssignments, loadedFeeRules, loadedStats] = await Promise.all([
            fetchJson<AdminPointSummary[]>("/api/admin/points", "Chargement des points impossible."),
            fetchJson<AgentSummary[]>("/api/admin/agents", "Chargement des agents impossible."),
            fetchJson<ClientSummary[]>("/api/admin/clients", "Chargement des clients impossible."),
            fetchJson<AgentAssignment[]>("/api/admin/point-agents", "Chargement des affectations impossible."),
            fetchJson<FeeRule[]>("/api/admin/fee-rules", "Chargement des tarifs impossible."),
            fetchJson<AdminDashboardStats>("/api/admin/dashboard", "Chargement des statistiques impossible."),
          ]);
          if (active) {
            setPoints(loadedPoints);
            setAgents(loadedAgents);
            setClients(loadedClients);
            setAssignments(loadedAssignments);
            setFeeRules(loadedFeeRules);
            setAdminStats(loadedStats);
          }
        } else if (user.role === "agent") {
          const [loadedPoints, loadedOperations, loadedFees, loadedStats] = await Promise.all([
            fetchJson<AgentPoints>("/api/agent/points", "Chargement des points de vente impossible."),
            fetchJson<{ items: TransferOperation[] }>("/api/agent/operations", "Chargement des opérations impossible."),
            fetchJson<FeeRule[]>("/api/fees", "Chargement des tarifs impossible."),
            fetchJson<AgentDashboardStats>("/api/agent/dashboard", "Chargement des statistiques impossible."),
          ]);
          if (active) {
            setAgentPoints(loadedPoints);
            setOperations(loadedOperations.items);
            setFeeRules(loadedFees);
            setAgentStats(loadedStats);
          }
        } else {
          const [loadedTransfers, loadedFees] = await Promise.all([
            fetchJson<{ items: TransferOperation[] }>(
              "/api/client/transfers",
              "Chargement de l’historique des transferts impossible.",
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

  async function loadAdminOperations(
    offset: number,
    search = adminOperationSearch,
    statusFilter = adminOperationStatus,
    reportContext = adminOperationReportContext,
  ) {
    const requestId = ++adminOperationsRequestId.current;
    setAdminOperationsLoading(true);
    setError("");
    try {
      const parameters = new URLSearchParams({
        limit: String(OPERATIONS_PAGE_SIZE),
        offset: String(offset),
      });
      if (search.trim()) parameters.set("search", search.trim());
      if (statusFilter !== "all") parameters.set("status", statusFilter);
      if (reportContext) {
        Object.entries(reportContext).forEach(([key, value]) => {
          if (key !== "description" && value) parameters.set(key, value);
        });
      }
      const response = await apiFetch(`/api/admin/operations?${parameters.toString()}`);
      await ensureSuccess(response, "Chargement des transferts impossible.");
      const result: AdminOperationsResponse = await response.json();
      if (requestId !== adminOperationsRequestId.current) return;
      setAdminOperations(result.items);
      setAdminOperationsTotal(result.total);
      setAdminOperationsOffset(result.offset);
    } catch (operationsError: unknown) {
      if (requestId === adminOperationsRequestId.current) {
        setError(operationsError instanceof Error
          ? operationsError.message
          : "Chargement des transferts impossible.");
      }
    } finally {
      if (requestId === adminOperationsRequestId.current) setAdminOperationsLoading(false);
    }
  }

  function openReportOperations(
    context: AdminOperationReportContext,
    statusFilter: AdminOperationStatusFilter,
  ) {
    setAdminOperationSearch("");
    setAdminOperationStatus(statusFilter);
    setAdminOperationReportContext(context);
    setPage("admin-operations");
    void loadAdminOperations(0, "", statusFilter, context);
  }

  function clearReportOperationContext() {
    setAdminOperationReportContext(null);
    void loadAdminOperations(0, adminOperationSearch, adminOperationStatus, null);
  }

  async function loadAgentHistory(
    offset: number,
    search = agentHistorySearch,
    statusFilter: AgentOperationStatusFilter = agentHistoryStatus,
  ) {
    const requestId = ++agentHistoryRequestId.current;
    setAgentHistoryLoading(true);
    setError("");
    try {
      const parameters = new URLSearchParams({
        limit: String(OPERATIONS_PAGE_SIZE),
        offset: String(offset),
      });
      if (search.trim()) parameters.set("search", search.trim());
      if (statusFilter !== "all") parameters.set("status", statusFilter);
      const response = await apiFetch(`/api/agent/operations/history?${parameters.toString()}`);
      await ensureSuccess(response, "Chargement des opérations impossible.");
      const result: AgentOperationsResponse = await response.json();
      if (requestId !== agentHistoryRequestId.current) return;
      setAgentHistoryOperations(result.items);
      setAgentHistoryTotal(result.total);
      setAgentHistoryOffset(result.offset);
    } catch (historyError: unknown) {
      if (requestId === agentHistoryRequestId.current) {
        setError(historyError instanceof Error
          ? historyError.message
          : "Chargement des opérations impossible.");
      }
    } finally {
      if (requestId === agentHistoryRequestId.current) setAgentHistoryLoading(false);
    }
  }

  function navigateAgentHistory(nextPage: "agent-operations" | "agent-paid") {
    setPage(nextPage);
    void loadAgentHistory(
      0,
      agentHistorySearch,
      nextPage === "agent-paid" ? "paid" : agentHistoryStatus,
    );
  }

  async function cancelAdminOperation(operationId: string, reason: string) {
    setError("");
    try {
      const response = await apiFetch(`/api/admin/operations/${encodeURIComponent(operationId)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ reason }),
      });
      await ensureSuccess(response, "L’annulation du transfert a échoué.");
      setNotice("Transfert annulé. Le montant reste dans la caisse jusqu’au remboursement physique.");
      await loadAdminOperations(adminOperationsOffset, adminOperationSearch, adminOperationStatus);
    } catch (cancelError: unknown) {
      setError(cancelError instanceof Error ? cancelError.message : "L’annulation du transfert a échoué.");
    }
  }

  async function confirmAgentRefund(operationId: string, amount: string) {
    setError("");
    try {
      const response = await apiFetch(`/api/agent/operations/${encodeURIComponent(operationId)}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ amount, refund_confirmed: true }),
      });
      await ensureSuccess(response, "La confirmation du remboursement a échoué.");
      setNotice("Remboursement physique confirmé et enregistré dans la caisse.");
      await loadAgentHistory(agentHistoryOffset, agentHistorySearch, agentHistoryStatus);
      setReloadVersion((version) => version + 1);
    } catch (refundError: unknown) {
      setError(refundError instanceof Error ? refundError.message : "La confirmation du remboursement a échoué.");
    }
  }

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

  async function createAccount(event: FormEvent<HTMLFormElement>, fixedRole?: "admin" | "agent" | "client") {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const phoneCountry = fixedRole === "client" ? clientPhoneCountry : teamPhoneCountry;
    const body = {
      full_name: String(formData.get("full_name") ?? ""),
      phone: internationalPhoneNumber(String(formData.get("phone") ?? ""), phoneCountry),
      password: String(formData.get("password") ?? ""),
      role: fixedRole ?? String(formData.get("role") ?? ""),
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

  async function sendDepositRequest(request: PendingDepositRequest, form?: HTMLFormElement | null) {
    setSubmitting(true);
    setError("");
    setNotice("");
    setDepositReceiptId(null);
    setDepositWhatsAppUrl(null);
    let retryable = true;
    try {
      const response = await apiFetch("/api/agent/operations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
          "Idempotency-Key": request.key,
        },
        body: JSON.stringify(request.payload),
      });
      if (!response.ok) {
        retryable = response.status >= 500 || response.status === 408;
        const payload: unknown = await response.json();
        throw new Error(responseMessage(payload, "Enregistrement du transfert impossible."));
      }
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
        | "qr_reference"
      > = await response.json();
      setDepositReceiptId(created.id);
      if (created.qr_reference) {
        setDepositWhatsAppUrl(
          getWhatsAppInviteUrl(
            request.payload.recipient_name,
            request.payload.recipient_phone,
            created.qr_reference,
            initialLocale,
          ),
        );
      }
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
      setPendingDeposit(null);
      setSelectedSourcePointId("");
      setSelectedDestinationPointId("");
      setAmountInput("");
      setSenderPaysFee(false);
      form?.reset();
      setReloadVersion((version) => version + 1);
    } catch (depositError: unknown) {
      const message = depositError instanceof Error
        ? depositError.message
        : "Enregistrement du transfert impossible.";
      if (retryable) {
        setPendingDeposit(request);
        setDepositKey(request.key);
        setError(`${message} Le transfert peut déjà être enregistré : utilisez « Réessayer sans doublon ».`);
      } else {
        setPendingDeposit(null);
        setDepositKey("");
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function recordDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingDeposit) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const senderPhone = String(values.get("sender_phone") ?? "");
    const recipientPhone = String(values.get("recipient_phone") ?? "");
    const request: PendingDepositRequest = {
      key: depositKey || crypto.randomUUID(),
      payload: {
        sender_name: String(values.get("sender_name") ?? ""),
        sender_phone: senderPhone ? internationalPhoneNumber(senderPhone, senderPhoneCountry) : null,
        recipient_name: String(values.get("recipient_name") ?? ""),
        recipient_phone: internationalPhoneNumber(recipientPhone, recipientPhoneCountry),
        amount_sent: String(values.get("amount_sent") ?? ""),
        sender_pays_fee: senderPaysFee,
        source_point_id: String(values.get("source_point_id") ?? ""),
        destination_point_id: String(values.get("destination_point_id") ?? ""),
      },
    };
    setDepositKey(request.key);
    setPendingDeposit(request);
    await sendDepositRequest(request, form);
  }

  async function retryDeposit() {
    if (!pendingDeposit || !online || submitting) return;
    await sendDepositRequest(pendingDeposit, depositFormRef.current);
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
    setError("");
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

  const additionalPageTitles: Partial<Record<WorkspacePage, string>> = {
    "agent-operations": "Toutes les opérations",
    "agent-paid": "Paiements confirmés",
    "agent-points": "Points affectés",
  };
  const pageTitle = navigation.find((item) => item.id === page)?.label
    ?? additionalPageTitles[page]
    ?? "Mon espace";
  const activePoints = points.filter((point) => point.active);
  const activeAgents = agents.filter((agent) => agent.role === "agent");
  const filteredClients = clients.filter((client) => {
    const query = clientSearch.trim().toLocaleLowerCase("fr");
    return !query
      || client.full_name.toLocaleLowerCase("fr").includes(query)
      || client.phone.includes(query);
  });
  const assignedPointIds = new Set(agentPoints?.assigned_points.map((point) => point.id) ?? []);
  const otherPendingPayouts = operations.filter((operation) =>
    operation.status === "awaiting_payout"
    && assignedPointIds.has(operation.destination_point.id)
    && operation.id !== scannedOperation?.id,
  );
  const normalizedPayoutSearch = payoutSearch.trim().toLocaleLowerCase("fr");
  const filteredPendingPayouts = otherPendingPayouts.filter((operation) => {
    if (!normalizedPayoutSearch) return true;
    return [
      operation.id,
      operation.receipt_number,
      operation.sender_name,
      operation.recipient_name,
      operation.source_point.name,
      operation.source_point.city,
      operation.destination_point.name,
      operation.destination_point.city,
      operation.amount_to_receive,
      formatAmount(operation.amount_to_receive, operation.destination_currency),
    ].some((value) => value.toLocaleLowerCase("fr").includes(normalizedPayoutSearch));
  });
  const recentOperations = [...operations]
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
    .slice(0, 8);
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
    .filter((operation) => operation.status === "awaiting_payout" && operation.direction !== "sent")
    .reduce<Record<CurrencyCode, bigint>>((totals, operation) => {
      const cents = parseScaledDecimal(operation.amount_to_receive, 2);
      if (cents === null) throw new Error("Montant reçu invalide.");
      totals[operation.destination_currency] += cents;
      return totals;
    }, { XOF: BigInt(0), XAF: BigInt(0) });

  if (user.role === "client") {
    return (
      <>
        <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
        <ClientWorkspace
          feeRules={feeRules}
          loading={loading}
          online={online}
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
      </>
    );
  }

  return (
    <main className={`${styles.workspace} ${user.role === "agent" ? styles.agentWorkspace : ""}`}>
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      {!online ? (
        <div className={styles.offlineBanner} role="status">
          Connexion interrompue. Vérifiez votre réseau avant de réessayer une opération.
        </div>
      ) : null}
      <aside className={styles.sidebar}>
        <div className={styles.brand}><Building2 size={21} /><strong>T TRANSFERT</strong></div>
        <p className={styles.sectionLabel}>ESPACE {user.role.toUpperCase()}</p>
        <nav aria-label="Navigation de l’espace">
          {navigation.map((item) => (
            <button
              aria-current={page === item.id ? "page" : undefined}
              className={page === item.id ? styles.navActive : ""}
              key={item.id}
              onClick={() => {
                setPage(item.id);
                setNotice("");
                setError("");
                if (item.id === "admin-operations") {
                  void loadAdminOperations(0, adminOperationSearch, adminOperationStatus);
                }
              }}
              type="button"
            >
              <item.icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        {user.role === "agent" ? (
          <section className={styles.sidebarRecent}>
            <button
              aria-controls={recentOperationsOpen ? "agent-recent-operations" : undefined}
              aria-expanded={recentOperationsOpen}
              className={styles.sidebarRecentToggle}
              onClick={() => setRecentOperationsOpen((open) => !open)}
              type="button"
            >
              <Clock3 size={15} />
              <span>Opérations récentes</span>
              <span className={styles.sidebarRecentCount}>{operations.length}</span>
              <ChevronRight
                className={recentOperationsOpen ? styles.sidebarRecentExpanded : ""}
                size={15}
              />
            </button>
            {recentOperationsOpen ? (
              <div aria-label="Les huit opérations les plus récentes" className={styles.sidebarRecentList} id="agent-recent-operations">
                {recentOperations.length ? recentOperations.map((operation) => (
                  <article className={styles.sidebarRecentItem} key={operation.id}>
                    <div className={styles.sidebarRecentItemHeading}>
                      <strong>{operation.receipt_number}</strong>
                      <span className={operation.status === "awaiting_payout"
                        ? styles.sidebarRecentPending
                        : operation.status === "paid"
                          ? styles.sidebarRecentPaid
                          : styles.sidebarRecentCancelled}
                      >
                        {operation.status === "awaiting_payout"
                          ? "À retirer"
                          : operation.status === "paid" ? "Payé" : "Annulé"}
                      </span>
                    </div>
                    <span className={styles.sidebarRecentPeople} title={`${operation.sender_name} → ${operation.recipient_name}`}>
                      {operation.sender_name} → {operation.recipient_name}
                    </span>
                    <small>{operation.source_point.city} → {operation.destination_point.city}</small>
                  </article>
                )) : (
                  <p className={styles.sidebarRecentEmpty}>
                    {loading ? "Chargement des opérations…" : "Aucune opération enregistrée."}
                  </p>
                )}
              </div>
            ) : null}
          </section>
        ) : null}
        <div className={styles.userCard}>
          <span className={styles.avatar}><UserRound size={17} /></span>
          <span><strong>{user.full_name}</strong><small>{user.phone}</small></span>
        </div>
        <button aria-label="Se déconnecter" className={styles.signOutButton} onClick={() => void signOut()} type="button">
          <LogOut size={16} /> <span>Déconnexion</span>
        </button>
      </aside>
      <section className={styles.main}>
        <header className={styles.header}>
          <div><p className={styles.eyebrow}>VOTRE ESPACE</p><h1>{pageTitle}</h1></div>
          <div className={styles.headerActions}>
            <span className={styles.roleBadge}>{user.role}</span>
            <button
              aria-label="Actualiser les données"
              className={styles.refreshButton}
              disabled={loading}
              onClick={() => {
                setError("");
                setLoading(true);
                setReloadVersion((version) => version + 1);
                if (page === "admin-operations" && isAdmin) {
                  void loadAdminOperations(0, adminOperationSearch, adminOperationStatus);
                }
                if (page === "agent-operations" && user.role === "agent") {
                  void loadAgentHistory(0, agentHistorySearch, agentHistoryStatus);
                }
                if (page === "agent-paid" && user.role === "agent") {
                  void loadAgentHistory(0, agentHistorySearch, "paid");
                }
              }}
              type="button"
            >
              <RefreshCw size={16} />
              <span>Actualiser</span>
            </button>
          </div>
        </header>
        {loading ? <p className={styles.loading}>Chargement des données sécurisées…</p> : null}
        {page === "dashboard" && isAdmin ? (
          <AdminDashboard
            loading={loading}
            onNavigate={(nextPage) => {
              setPage(nextPage);
              if (nextPage === "admin-operations") {
                void loadAdminOperations(0, adminOperationSearch, adminOperationStatus);
              }
            }}
            stats={adminStats}
          />
        ) : null}
        {page === "dashboard" && user.role === "agent" ? (
          <AgentDashboard
            loading={loading}
            onNavigate={(nextPage) => {
              if (nextPage === "agent-operations" || nextPage === "agent-paid") {
                navigateAgentHistory(nextPage);
                return;
              }
              setPage(nextPage);
            }}
            stats={agentStats}
          />
        ) : null}
        {page === "accounts" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Créer un compte d’équipe</h2>
                <p>Créez un accès pour un agent ou un autre administrateur. Les clients se gèrent dans l’onglet dédié.</p>
              </div>
              <form className={styles.form} onSubmit={(event) => void createAccount(event)}>
                <label>Nom complet<input autoComplete="name" maxLength={200} minLength={2} name="full_name" required /></label>
                <label>
                  Téléphone
                  <span className={styles.phoneEntry}>
                    <span className={styles.phoneCountryPicker}>
                      <span
                        aria-hidden="true"
                        className={`${styles.phoneFlag} ${teamPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag}`}
                      />
                      <select
                        aria-label="Pays et indicatif du compte équipe"
                        onChange={(event) => setTeamPhoneCountry(event.target.value === "TD" ? "TD" : "SN")}
                        value={teamPhoneCountry}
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
                      placeholder={phoneCountryDetails[teamPhoneCountry].placeholder}
                      required
                    />
                  </span>
                  <small className={styles.phoneHint}>L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un numéro international.</small>
                </label>
                <label>Rôle
                  <select defaultValue="agent" name="role">
                    <option value="agent">Agent</option>
                    <option value="admin">Administrateur</option>
                  </select>
                </label>
                <label>Mot de passe temporaire (12 caractères minimum)
                  <input autoComplete="new-password" maxLength={128} minLength={12} name="password" required type="password" />
                </label>
                <button className={styles.primaryButton} disabled={submitting} type="submit">
                  {submitting ? "Création…" : "Créer le compte équipe"} <ArrowRight size={17} />
                </button>
              </form>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>À configurer</h2>
                <p>Suivez ces étapes pour que l’équipe puisse traiter les transferts.</p>
              </div>
              <ol className={styles.setupChecklist}>
                <li className={points.length ? styles.setupComplete : ""}><span>{points.length ? "✓" : "1"}</span><div><strong>Créer les points de vente</strong><small>{points.length} point(s) configuré(s)</small></div></li>
                <li className={assignments.length ? styles.setupComplete : ""}><span>{assignments.length ? "✓" : "2"}</span><div><strong>Affecter les agents</strong><small>{assignments.length} affectation(s) active(s)</small></div></li>
                <li className={feeRules.filter((rule) => rule.active && rule.exchange_rate).length >= 2 ? styles.setupComplete : ""}><span>{feeRules.filter((rule) => rule.active && rule.exchange_rate).length >= 2 ? "✓" : "3"}</span><div><strong>Configurer les frais et taux</strong><small>{feeRules.filter((rule) => rule.active && rule.exchange_rate).length}/2 trajets prêts</small></div></li>
              </ol>
              <button className={styles.secondaryButton} onClick={() => setPage("points")} type="button">Configurer les points <ArrowRight size={15} /></button>
            </section>
          </div>
        ) : null}
        {page === "clients" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Ajouter un client</h2>
                <p>Création manuelle sans OTP SMS. Le numéro ne sera pas vérifié tant que la vérification SMS n’est pas intégrée.</p>
              </div>
              <form className={styles.form} onSubmit={(event) => void createAccount(event, "client")}>
                <label>Nom complet<input autoComplete="name" maxLength={200} minLength={2} name="full_name" required /></label>
                <label>
                  Téléphone
                  <span className={styles.phoneEntry}>
                    <span className={styles.phoneCountryPicker}>
                      <span
                        aria-hidden="true"
                        className={`${styles.phoneFlag} ${clientPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag}`}
                      />
                      <select
                        aria-label="Pays et indicatif du client"
                        onChange={(event) => setClientPhoneCountry(event.target.value === "TD" ? "TD" : "SN")}
                        value={clientPhoneCountry}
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
                      placeholder={phoneCountryDetails[clientPhoneCountry].placeholder}
                      required
                    />
                  </span>
                  <small className={styles.phoneHint}>L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un numéro international.</small>
                </label>
                <label>Mot de passe initial (12 caractères minimum)
                  <input autoComplete="new-password" maxLength={128} minLength={12} name="password" required type="password" />
                </label>
                <button className={styles.primaryButton} disabled={submitting} type="submit">
                  {submitting ? "Création…" : "Créer le client"} <ArrowRight size={17} />
                </button>
              </form>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Clients enregistrés</h2>
                <p>{filteredClients.length} sur {clients.length} client(s) · coordonnées visibles uniquement par l’administration</p>
              </div>
              <label className={styles.searchField}>
                <Search size={16} aria-hidden="true" />
                <input
                  autoComplete="off"
                  onChange={(event) => setClientSearch(event.target.value)}
                  placeholder="Rechercher par nom ou téléphone"
                  type="search"
                  value={clientSearch}
                />
              </label>
              <div className={styles.list}>
                {filteredClients.map((client) => (
                  <article className={styles.listRow} key={client.id}>
                    <div><strong>{client.full_name}</strong><span>{client.phone}</span></div>
                    <span className={styles.statusBadge}>Client</span>
                  </article>
                ))}
                {!clients.length ? <p className={styles.muted}>Aucun client enregistré. Utilisez le formulaire pour en ajouter un.</p> : null}
                {clients.length > 0 && !filteredClients.length ? <p className={styles.muted}>Aucun client ne correspond à cette recherche.</p> : null}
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
                {points.map((point) => {
                  const cashSession = point.active_cash_session;
                  return (
                    <article className={styles.adminPointEntry} key={point.id}>
                      <div className={styles.adminPointIdentity}>
                        <strong>{point.name}</strong>
                        <span>{point.city} · {countryName(point.country_code)}</span>
                      </div>
                      <span className={point.active ? styles.statusActive : styles.statusInactive}>
                        {point.active ? "Actif" : "Inactif"}
                      </span>
                      {cashSession ? (
                        <section className={styles.adminPointSession}>
                          <div className={styles.adminPointSessionHeading}>
                            <div>
                              <strong>Session de caisse ouverte</strong>
                              <span>
                                {cashSession.opened_by.full_name} · {cashSession.opened_by.phone}
                              </span>
                            </div>
                            <span className={styles.statusActive}>En cours</span>
                          </div>
                          <div className={styles.adminPointSessionMeta}>
                            <div>
                              <span>Ouverte le</span>
                              <strong>{new Date(cashSession.opened_at).toLocaleString("fr-FR")}</strong>
                            </div>
                            <div>
                              <span>Fonds compté à l’ouverture</span>
                              <strong>{formatAmount(cashSession.opening_balance, cashSession.currency)}</strong>
                            </div>
                            <div>
                              <span>Dépôts espèces</span>
                              <strong>{formatAmount(cashSession.cash_deposits, cashSession.currency)}</strong>
                            </div>
                            <div>
                              <span>Paiements et remboursements</span>
                              <strong>{formatAmount(cashSession.cash_payouts, cashSession.currency)}</strong>
                            </div>
                            {cashSession.opening_expected_balance !== null ? (
                              <>
                                <div>
                                  <span>Clôture précédente</span>
                                  <strong>{formatAmount(cashSession.opening_expected_balance, cashSession.currency)}</strong>
                                </div>
                                <div>
                                  <span>Écart à la relève</span>
                                  <strong>{formatAmount(cashSession.opening_variance, cashSession.currency)}</strong>
                                </div>
                              </>
                            ) : null}
                          </div>
                        </section>
                      ) : (
                        <p className={styles.adminPointNoSession}>Aucune session de caisse ouverte</p>
                      )}
                    </article>
                  );
                })}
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
                    <p>Les frais sont configurables. La parité XOF/XAF est fixe : 1 XOF = 1 XAF.</p>
                  </div>
                  <form className={styles.form} onSubmit={(event) => void saveFeeRule(event, corridor.source, corridor.destination)}>
                    <label>Frais (%)<input defaultValue={rule?.fee_percent ?? corridor.defaultFee} max="99.99" min="0" name="fee_percent" required step="0.01" type="number" /></label>
                    <label>Taux de change fixe
                      <input name="exchange_rate" readOnly required step="0.00000001" type="number" value="1" />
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
        {page === "admin-operations" && isAdmin ? (
          <AdminOperationsPanel
            reportContext={adminOperationReportContext}
            items={adminOperations}
            limit={OPERATIONS_PAGE_SIZE}
            loading={adminOperationsLoading}
            offset={adminOperationsOffset}
            onApplyFilters={(search, statusFilter) => {
              void loadAdminOperations(0, search, statusFilter);
            }}
            onCancel={cancelAdminOperation}
            onClearReportContext={clearReportOperationContext}
            onPageChange={(offset) => {
              void loadAdminOperations(offset, adminOperationSearch, adminOperationStatus);
            }}
            onSearchChange={setAdminOperationSearch}
            onStatusChange={setAdminOperationStatus}
            search={adminOperationSearch}
            statusFilter={adminOperationStatus}
            total={adminOperationsTotal}
          />
        ) : null}
        {page === "financial-reports" && isAdmin ? (
          <AdminFinancialReportsPanel
            agents={agents}
            csrfToken={csrfToken}
            onOpenOperations={openReportOperations}
            onError={setError}
            onNotice={setNotice}
            points={points}
            reloadVersion={reloadVersion}
          />
        ) : null}
        {page === "cash-session" && user.role === "agent" ? (
          <AgentCashSessionPanel
            csrfToken={csrfToken}
            onError={setError}
            onNotice={setNotice}
            points={agentPoints?.assigned_points ?? EMPTY_POINTS}
            userId={user.id}
          />
        ) : null}
        {(page === "agent-operations" || page === "agent-paid") && user.role === "agent" ? (
          <AgentOperationsPanel
            items={agentHistoryOperations}
            limit={OPERATIONS_PAGE_SIZE}
            loading={agentHistoryLoading}
            offset={agentHistoryOffset}
            onApplyFilters={(search, statusFilter) => {
              setAgentHistorySearch(search);
              if (page === "agent-operations") setAgentHistoryStatus(statusFilter);
              void loadAgentHistory(0, search, page === "agent-paid" ? "paid" : statusFilter);
            }}
            onConfirmRefund={(operation) => void confirmAgentRefund(
              operation.id,
              operation.refund_amount ?? operation.amount_sent,
            )}
            onPageChange={(offset) => {
              void loadAgentHistory(
                offset,
                agentHistorySearch,
                page === "agent-paid" ? "paid" : agentHistoryStatus,
              );
            }}
            onSearchChange={setAgentHistorySearch}
            onStatusChange={setAgentHistoryStatus}
            search={agentHistorySearch}
            statusFilter={page === "agent-paid" ? "paid" : agentHistoryStatus}
            total={agentHistoryTotal}
            fixedStatus={page === "agent-paid" ? "paid" : null}
          />
        ) : null}
        {page === "agent-points" && user.role === "agent" ? (
          <AgentAssignedPointsPanel
            loading={loading}
            points={agentPoints?.assigned_points ?? []}
          />
        ) : null}
        {page === "operations" && user.role === "agent" ? (
          <section className={`${styles.panel} ${styles.depositPanel}`}>
              <div className={styles.panelHeading}>
                <h2>Enregistrer un dépôt</h2>
                <p>Saisissez le montant du transfert et indiquez si l’expéditeur règle les frais ou s’ils seront déduits à destination.</p>
              </div>
              <form className={styles.form} onSubmit={(event) => void recordDeposit(event)} ref={depositFormRef}>
                <fieldset className={styles.depositFormFieldset} disabled={Boolean(pendingDeposit)}>
                <label>Point de départ
                  <select
                    value={selectedSourcePointId}
                    name="source_point_id"
                    onChange={(event) => {
                      const sourcePointId = event.target.value;
                      const sourcePoint = agentPoints?.assigned_points.find((point) => point.id === sourcePointId);
                      setSelectedSourcePointId(sourcePointId);
                      if (sourcePoint) {
                        setSenderPhoneCountry(sourcePoint.country_code);
                        const destination = agentPoints?.available_destinations.find(
                          (point) => point.country_code !== sourcePoint.country_code,
                        );
                        if (destination) setRecipientPhoneCountry(destination.country_code);
                      }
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
                      const destinationPointId = event.target.value;
                      const destinationPoint = eligibleDestinations.find((point) => point.id === destinationPointId);
                      setSelectedDestinationPointId(destinationPointId);
                      if (destinationPoint) setRecipientPhoneCountry(destinationPoint.country_code);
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
                <label>
                  Téléphone de l’expéditeur (facultatif)
                  <span className={styles.phoneEntry}>
                    <span className={styles.phoneCountryPicker}>
                      <span
                        aria-hidden="true"
                        className={`${styles.phoneFlag} ${senderPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag}`}
                      />
                      <select
                        aria-label="Pays et indicatif de l’expéditeur"
                        onChange={(event) => {
                          setSenderPhoneCountry(event.target.value === "TD" ? "TD" : "SN");
                          setDepositKey("");
                        }}
                        value={senderPhoneCountry}
                      >
                        <option value="TD">+235 Tchad</option>
                        <option value="SN">+221 Sénégal</option>
                      </select>
                    </span>
                    <input
                      autoComplete="tel-national"
                      inputMode="tel"
                      maxLength={32}
                      name="sender_phone"
                      onChange={() => setDepositKey("")}
                      placeholder={phoneCountryDetails[senderPhoneCountry].placeholder}
                    />
                  </span>
                  <small className={styles.phoneHint}>L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un numéro international.</small>
                </label>
                <label>Nom du bénéficiaire<input maxLength={200} minLength={2} name="recipient_name" onChange={() => setDepositKey("")} required /></label>
                <label>
                  Téléphone du bénéficiaire
                  <span className={styles.phoneEntry}>
                    <span className={styles.phoneCountryPicker}>
                      <span
                        aria-hidden="true"
                        className={`${styles.phoneFlag} ${recipientPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag}`}
                      />
                      <select
                        aria-label="Pays et indicatif du bénéficiaire"
                        onChange={(event) => {
                          setRecipientPhoneCountry(event.target.value === "TD" ? "TD" : "SN");
                          setDepositKey("");
                        }}
                        value={recipientPhoneCountry}
                      >
                        <option value="TD">+235 Tchad</option>
                        <option value="SN">+221 Sénégal</option>
                      </select>
                    </span>
                    <input
                      autoComplete="tel-national"
                      inputMode="tel"
                      maxLength={32}
                      name="recipient_phone"
                      onChange={() => setDepositKey("")}
                      placeholder={phoneCountryDetails[recipientPhoneCountry].placeholder}
                      required
                    />
                  </span>
                  <small className={styles.phoneHint}>L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un numéro international.</small>
                </label>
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
                </fieldset>
              </form>
              {pendingDeposit ? (
                <div className={styles.depositRetryNotice} role="status">
                  <span>
                    L’envoi n’a pas été confirmé. La reprise renverra exactement les mêmes données avec la clé anti-doublon.
                  </span>
                  <button
                    className={styles.secondaryButton}
                    disabled={!online || submitting}
                    onClick={() => void retryDeposit()}
                    type="button"
                  >
                    {submitting ? "Vérification en cours…" : "Réessayer sans doublon"}
                  </button>
                </div>
              ) : null}
              {depositReceiptId ? (
                <>
                  <ReceiptDownloadButton
                    endpoint={`/api/agent/operations/${encodeURIComponent(depositReceiptId)}/receipt`}
                    label="Télécharger le ticket de dépôt"
                  />
                  {depositWhatsAppUrl ? (
                    <a
                      className={styles.secondaryButton}
                      href={depositWhatsAppUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <MessageCircle size={17} /> Préparer l’invitation WhatsApp
                    </a>
                  ) : null}
                </>
              ) : null}
          </section>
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
            <label className={styles.searchField}>
              <Search aria-hidden="true" size={16} />
              <input
                aria-label="Rechercher un retrait en attente"
                autoComplete="off"
                onChange={(event) => setPayoutSearch(event.target.value)}
                placeholder="Nom, numéro de reçu, ville ou montant"
                type="search"
                value={payoutSearch}
              />
            </label>
            {qrLookupLoading ? <p className={styles.loading}>Recherche du reçu…</p> : null}
            <div className={styles.operationList}>
              {scannedOperation ? (
                <article className={styles.operationCard} key={scannedOperation.id}>
                  <OperationDetails operation={scannedOperation} />
                  {scannedOperation.status === "awaiting_payout" ? (
                    <RecipientWhatsAppButton operation={scannedOperation} locale={initialLocale} />
                  ) : null}
                  <ReceiptDownloadButton
                    endpoint={`/api/agent/operations/${encodeURIComponent(scannedOperation.id)}/receipt`}
                    label="Générer le reçu"
                  />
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
              {filteredPendingPayouts.map((operation) => (
                <article className={styles.operationCard} key={operation.id}>
                  <OperationDetails operation={operation} />
                  <ReceiptDownloadButton
                    endpoint={`/api/agent/operations/${encodeURIComponent(operation.id)}/receipt`}
                    label="Générer le reçu de dépôt"
                  />
                  <RecipientWhatsAppButton operation={operation} locale={initialLocale} />
                  <PayoutConfirmationForm operation={operation} submitting={submitting} onConfirm={confirmPayout} />
                </article>
              ))}
              {!filteredPendingPayouts.length ? (
                <p className={styles.muted}>
                  {normalizedPayoutSearch
                    ? "Aucun retrait en attente ne correspond à cette recherche."
                    : scannedOperation?.status === "awaiting_payout"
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

function AgentCashSessionPanel({
  csrfToken,
  onError,
  onNotice,
  points,
  userId,
}: {
  csrfToken: string;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  points: PointSummary[];
  userId: string;
}) {
  const [pointId, setPointId] = useState(points[0]?.id ?? "");
  const [sessionStatus, setSessionStatus] = useState<CashSessionStatus | null>(null);
  const [preview, setPreview] = useState<{
    pointId: string;
    sessionId: string;
    data: CashSessionPreview;
  } | null>(null);
  const [openingBalance, setOpeningBalance] = useState("");
  const [countedBalance, setCountedBalance] = useState("");
  const [adjustments, setAdjustments] = useState<
    { id: number; direction: "in" | "out"; amount: string; reason: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const selectedPoint = points.find((item) => item.id === pointId) ?? points[0] ?? null;
  const activePointId = selectedPoint?.id ?? "";
  const activeSession = sessionStatus?.active_session ?? null;
  const isMySession = activeSession?.opened_by.id === userId;
  const currentPreview =
    preview?.pointId === activePointId && preview.sessionId === activeSession?.id
      ? preview.data
      : null;

  useEffect(() => {
    if (!selectedPoint) return;
    let active = true;
    fetchJson<CashSessionStatus>(
      `/api/agent/cash-sessions?point_id=${encodeURIComponent(selectedPoint.id)}`,
      "Chargement des sessions de caisse impossible.",
    )
      .then(async (nextStatus) => {
        if (!active) return;
        setSessionStatus(nextStatus);
        const lastClosed = nextStatus.last_closed_session;
        setOpeningBalance(lastClosed?.counted_balance ?? "");
        const openSession = nextStatus.active_session;
        if (openSession?.opened_by.id === userId) {
          const nextPreview = await fetchJson<CashSessionPreview>(
            `/api/agent/cash-sessions/${encodeURIComponent(openSession.id)}/preview`,
            "Calcul du solde de caisse impossible.",
          );
          if (!active) return;
          setPreview({
            pointId: selectedPoint.id,
            sessionId: openSession.id,
            data: nextPreview,
          });
        }
        onError("");
      })
      .catch((loadError: unknown) => {
        if (active) onError(loadError instanceof Error ? loadError.message : "Chargement de la session impossible.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [onError, refreshVersion, selectedPoint, userId]);

  async function submitOpening(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    onError("");
    try {
      const response = await apiFetch("/api/agent/cash-sessions/open", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          point_id: pointId,
          opening_balance: openingBalance,
        }),
      });
      await ensureSuccess(response, "L’ouverture de la caisse a échoué.");
      onNotice("Session de caisse ouverte. Les opérations en espèces sont maintenant autorisées.");
      setLoading(true);
      setRefreshVersion((version) => version + 1);
    } catch (openError: unknown) {
      onError(openError instanceof Error ? openError.message : "L’ouverture de la caisse a échoué.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitClosing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSession || !currentPreview) return;
    setSubmitting(true);
    onError("");
    try {
      const response = await apiFetch(
        `/api/agent/cash-sessions/${encodeURIComponent(activeSession.id)}/close`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({
            counted_balance: countedBalance,
            adjustments: adjustments.map(({ direction, amount, reason }) => ({
              direction,
              amount,
              reason,
            })),
          }),
        },
      );
      await ensureSuccess(response, "La clôture de la session a échoué.");
      onNotice("Session clôturée. Le solde compté est transmis au prochain agent.");
      setCountedBalance("");
      setAdjustments([]);
      setLoading(true);
      setRefreshVersion((version) => version + 1);
    } catch (closeError: unknown) {
      onError(closeError instanceof Error ? closeError.message : "La clôture de la session a échoué.");
    } finally {
      setSubmitting(false);
    }
  }

  const theoreticalBalanceCents = currentPreview
    ? (parseScaledDecimal(activeSession?.opening_balance ?? "0", 2) ?? BigInt(0))
      + (parseScaledDecimal(currentPreview.cash_deposits, 2) ?? BigInt(0))
      - (parseScaledDecimal(currentPreview.cash_payouts, 2) ?? BigInt(0))
      + adjustments.reduce((total, adjustment) => {
        const amount = parseScaledDecimal(adjustment.amount || "0", 2) ?? BigInt(0);
        return total + (adjustment.direction === "in" ? amount : -amount);
      }, BigInt(0))
    : BigInt(0);

  return (
    <div className={styles.contentGrid}>
      <section aria-busy={loading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Session de caisse</h2>
          <p>Ouvrez la caisse en comptant les espèces. À la relève, clôturez la session pour que l’agent suivant puisse ouvrir la sienne.</p>
        </div>
        {!points.length ? (
          <p className={styles.muted}>Aucun point ne vous est affecté. Contactez un administrateur.</p>
        ) : (
          <>
            <label className={styles.cashField}>
              Point de vente
              <select
                onChange={(event) => {
                  setPointId(event.target.value);
                  setLoading(true);
                }}
                value={activePointId}
              >
                {points.map((point) => (
                  <option key={point.id} value={point.id}>{point.name} · {point.city}</option>
                ))}
              </select>
            </label>
            {activeSession && !isMySession ? (
              <div className={styles.cashSessionNotice} role="status">
                <strong>Caisse déjà ouverte</strong>
                <span>
                  {activeSession.opened_by.full_name} a ouvert cette session le{" "}
                  {new Date(activeSession.opened_at).toLocaleString("fr-FR")}. Cette personne doit la clôturer avant votre prise de caisse.
                </span>
              </div>
            ) : null}
            {!activeSession ? (
              <form className={styles.form} onSubmit={(event) => void submitOpening(event)}>
                {sessionStatus?.last_closed_session ? (
                  <div className={styles.cashHandoverNotice}>
                    <strong>Relève de {sessionStatus.last_closed_session.closed_by?.full_name ?? "l’agent précédent"}</strong>
                    <span>
                      Solde de clôture précédent :{" "}
                      {formatAmount(
                        sessionStatus.last_closed_session.counted_balance ?? "0",
                        sessionStatus.last_closed_session.currency,
                      )}. Comptez les espèces présentes pour l’ouverture; tout écart sera tracé.
                    </span>
                  </div>
                ) : (
                  <p className={styles.muted}>Première session pour ce point : saisissez le fonds de caisse physique de départ.</p>
                )}
                <label>Espèces comptées à l’ouverture
                  <input
                    min="0"
                    onChange={(event) => setOpeningBalance(event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={openingBalance}
                  />
                </label>
                {sessionStatus?.last_closed_session && openingBalance !== "" ? (
                  <p className={styles.muted}>
                    Écart à la clôture précédente :{" "}
                    {formatCents(
                      (parseScaledDecimal(openingBalance, 2) ?? BigInt(0))
                      - (parseScaledDecimal(sessionStatus.last_closed_session.counted_balance ?? "0", 2) ?? BigInt(0)),
                      sessionStatus.last_closed_session.currency,
                    )}
                  </p>
                ) : null}
                <button className={styles.primaryButton} disabled={loading || submitting} type="submit">
                  {submitting ? "Ouverture…" : "Ouvrir la caisse"}
                </button>
              </form>
            ) : null}
            {activeSession && isMySession ? (
              <>
                <div className={styles.cashSessionNotice} role="status">
                  <strong>Session ouverte · {activeSession.currency}</strong>
                  <span>Depuis le {new Date(activeSession.opened_at).toLocaleString("fr-FR")} · fonds compté à l’ouverture : {formatAmount(activeSession.opening_balance, activeSession.currency)}</span>
                </div>
                {activeSession.opening_expected_balance !== null && activeSession.opening_variance !== "0.00" ? (
                  <p className={styles.cashSessionVariance}>
                    Écart de relève enregistré : {formatAmount(activeSession.opening_variance, activeSession.currency)}
                  </p>
                ) : null}
                <div className={styles.cashSummaryGrid}>
                  <div><span>Dépôts espèces</span><strong>{currentPreview ? formatAmount(currentPreview.cash_deposits, currentPreview.currency) : "—"}</strong></div>
                  <div><span>Paiements et remboursements</span><strong>{currentPreview ? formatAmount(currentPreview.cash_payouts, currentPreview.currency) : "—"}</strong></div>
                </div>
                <form className={styles.form} onSubmit={(event) => void submitClosing(event)}>
                  <section className={styles.cashAdjustments}>
                    <div className={styles.cashAdjustmentHeading}>
                      <div><strong>Ajustements motivés</strong><small>Entrée ou sortie hors transferts, avec motif obligatoire.</small></div>
                      <button
                        className={styles.secondaryButton}
                        onClick={() => setAdjustments((items) => [
                          ...items,
                          { id: Date.now(), direction: "out", amount: "", reason: "" },
                        ])}
                        type="button"
                      >
                        Ajouter
                      </button>
                    </div>
                    {adjustments.map((adjustment) => (
                      <div className={styles.cashAdjustmentRow} key={adjustment.id}>
                        <select
                          aria-label="Sens de l’ajustement"
                          onChange={(event) => setAdjustments((items) => items.map((item) =>
                            item.id === adjustment.id
                              ? { ...item, direction: event.target.value === "in" ? "in" : "out" }
                              : item,
                          ))}
                          value={adjustment.direction}
                        >
                          <option value="in">Entrée</option>
                          <option value="out">Sortie</option>
                        </select>
                        <input
                          aria-label="Montant de l’ajustement"
                          min="0.01"
                          onChange={(event) => setAdjustments((items) => items.map((item) =>
                            item.id === adjustment.id ? { ...item, amount: event.target.value } : item,
                          ))}
                          placeholder="Montant"
                          required
                          step="0.01"
                          type="number"
                          value={adjustment.amount}
                        />
                        <input
                          aria-label="Motif de l’ajustement"
                          maxLength={500}
                          minLength={3}
                          onChange={(event) => setAdjustments((items) => items.map((item) =>
                            item.id === adjustment.id ? { ...item, reason: event.target.value } : item,
                          ))}
                          placeholder="Motif obligatoire"
                          required
                          value={adjustment.reason}
                        />
                        <button
                          aria-label="Supprimer l’ajustement"
                          className={styles.iconButton}
                          onClick={() => setAdjustments((items) => items.filter((item) => item.id !== adjustment.id))}
                          type="button"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </section>
                  <label>Espèces comptées à la clôture
                    <input
                      min="0"
                      onChange={(event) => setCountedBalance(event.target.value)}
                      required
                      step="0.01"
                      type="number"
                      value={countedBalance}
                    />
                  </label>
                  <div className={styles.cashTheoreticalBalance}>
                    <span>Solde théorique de la session</span>
                    <strong>{currentPreview ? formatCents(theoreticalBalanceCents, currentPreview.currency) : "—"}</strong>
                  </div>
                  <button className={styles.primaryButton} disabled={loading || submitting || !currentPreview} type="submit">
                    {submitting ? "Clôture…" : "Clôturer et passer la caisse"}
                  </button>
                </form>
              </>
            ) : null}
          </>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Historique des sessions</h2>
          <p>Les relais et leurs écarts restent associés à chaque agent.</p>
        </div>
        <div className={styles.list}>
          {(sessionStatus?.history ?? []).map((cashSession) => (
            <article className={styles.listRow} key={cashSession.id}>
              <div>
                <strong>
                  {new Date(cashSession.opened_at).toLocaleString("fr-FR")}
                  {cashSession.variance !== null
                    ? ` · écart ${formatAmount(cashSession.variance, cashSession.currency)}`
                    : " · en cours"}
                </strong>
                <span>
                  {cashSession.point.name} · ouvert par {cashSession.opened_by.full_name}
                  {cashSession.counted_balance !== null
                    ? ` · compté ${formatAmount(cashSession.counted_balance, cashSession.currency)}`
                    : ""}
                </span>
              </div>
              <small>{cashSession.closed_by?.full_name ?? "Session active"}</small>
            </article>
          ))}
          {!sessionStatus?.history.length ? <p className={styles.muted}>Aucune session enregistrée pour ce point.</p> : null}
        </div>
      </section>
    </div>
  );
}

function AdminFinancialReportsPanel({
  agents,
  csrfToken,
  onOpenOperations,
  onError,
  onNotice,
  points,
  reloadVersion,
}: {
  agents: AgentSummary[];
  csrfToken: string;
  onOpenOperations: (
    context: AdminOperationReportContext,
    statusFilter: AdminOperationStatusFilter,
  ) => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  points: PointSummary[];
  reloadVersion: number;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [appliedRange, setAppliedRange] = useState({
    startDate: today,
    endDate: today,
    pointId: "",
    agentId: "",
    requestId: 0,
  });
  const [pointFilter, setPointFilter] = useState("");
  const [agentFilter, setAgentFilter] = useState("");
  const [report, setReport] = useState<AdminFinancialReport | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditSearch, setAuditSearch] = useState("");
  const [appliedAuditSearch, setAppliedAuditSearch] = useState("");
  const [auditError, setAuditError] = useState("");
  const [completedAuditRequestKey, setCompletedAuditRequestKey] = useState<string | null>(null);
  const [csvLoading, setCsvLoading] = useState(false);
  const [cashAlerts, setCashAlerts] = useState<CashAlertsResponse | null>(null);
  const [alertThresholdXof, setAlertThresholdXof] = useState("0");
  const [alertThresholdXaf, setAlertThresholdXaf] = useState("0");
  const [alertOpenHours, setAlertOpenHours] = useState("12");
  const [alertChangeReason, setAlertChangeReason] = useState("");
  const [alertsSaving, setAlertsSaving] = useState(false);
  const [alertsError, setAlertsError] = useState("");
  const [alertsReloadVersion, setAlertsReloadVersion] = useState(0);
  const [completedAlertsRequestKey, setCompletedAlertsRequestKey] = useState<string | null>(null);
  const [selectedCashSession, setSelectedCashSession] = useState<CashSession | null>(null);
  const requestKey = `${appliedRange.requestId}:${reloadVersion}`;
  const auditRequestKey = JSON.stringify([
    appliedAuditSearch,
    appliedRange.startDate,
    appliedRange.endDate,
    auditOffset,
    reloadVersion,
  ]);
  const alertsRequestKey = `${alertsReloadVersion}:${reloadVersion}`;
  const auditLoading = completedAuditRequestKey !== auditRequestKey;
  const alertsLoading = completedAlertsRequestKey !== alertsRequestKey;
  const [completedRequestKey, setCompletedRequestKey] = useState<string | null>(null);
  const loading = completedRequestKey !== requestKey;
  const filtersUnapplied = startDate !== appliedRange.startDate
    || endDate !== appliedRange.endDate
    || pointFilter !== appliedRange.pointId
    || agentFilter !== appliedRange.agentId;

  useEffect(() => {
    let active = true;
    fetchAdminReportData(
      appliedRange.startDate,
      appliedRange.endDate,
      appliedRange.pointId,
      appliedRange.agentId,
    )
      .then((nextReport) => {
        if (!active) return;
        setReport(nextReport);
        onError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          onError(
            loadError instanceof Error
              ? loadError.message
              : "Chargement du rapport impossible.",
          );
        }
      })
      .finally(() => {
        if (active) setCompletedRequestKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [appliedRange, onError, requestKey]);

  useEffect(() => {
    let active = true;
    const parameters = new URLSearchParams({
      limit: String(OPERATIONS_PAGE_SIZE),
      offset: String(auditOffset),
      start_date: appliedRange.startDate,
      end_date: appliedRange.endDate,
    });
    if (appliedAuditSearch) parameters.set("search", appliedAuditSearch);

    fetchJson<{ items: AuditEvent[]; total: number }>(
      `/api/admin/audit-events?${parameters.toString()}`,
      "Chargement du journal impossible.",
    )
      .then((result) => {
        if (!active) return;
        setAuditEvents(result.items);
        setAuditTotal(result.total);
        setAuditError("");
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setAuditError(loadError instanceof Error ? loadError.message : "Chargement du journal impossible.");
      })
      .finally(() => {
        if (active) setCompletedAuditRequestKey(auditRequestKey);
      });

    return () => {
      active = false;
    };
  }, [appliedAuditSearch, appliedRange.endDate, appliedRange.startDate, auditOffset, auditRequestKey, reloadVersion]);

  useEffect(() => {
    let active = true;
    fetchJson<CashAlertsResponse>("/api/admin/cash-alerts", "Chargement des alertes de caisse impossible.")
      .then((result) => {
        if (!active) return;
        setCashAlerts(result);
        setAlertThresholdXof(result.settings.variance_threshold_xof);
        setAlertThresholdXaf(result.settings.variance_threshold_xaf);
        setAlertOpenHours(String(result.settings.open_session_hours));
        setAlertsError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setAlertsError(
            loadError instanceof Error
              ? loadError.message
              : "Chargement des alertes de caisse impossible.",
          );
        }
      })
      .finally(() => {
        if (active) setCompletedAlertsRequestKey(alertsRequestKey);
      });

    return () => {
      active = false;
    };
  }, [alertsReloadVersion, alertsRequestKey, reloadVersion]);

  function loadReport() {
    if (startDate > endDate) {
      onError("La date de début doit précéder ou égaler la date de fin.");
      return;
    }
    onError("");
    setAuditError("");
    setAuditOffset(0);
    setAppliedRange((current) => ({
      startDate,
      endDate,
      pointId: pointFilter,
      agentId: agentFilter,
      requestId: current.requestId + 1,
    }));
  }

  async function downloadCsv() {
    const parameters = new URLSearchParams({
      start_date: appliedRange.startDate,
      end_date: appliedRange.endDate,
    });
    if (appliedRange.pointId) parameters.set("point_id", appliedRange.pointId);
    if (appliedRange.agentId) parameters.set("agent_id", appliedRange.agentId);
    setCsvLoading(true);
    try {
      const response = await apiFetch(`/api/admin/financial-report.csv?${parameters.toString()}`);
      await ensureSuccess(response, "Export CSV impossible.");
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `rapport-financier-${appliedRange.startDate}-${appliedRange.endDate}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
      onNotice("Rapport CSV téléchargé.");
    } catch (downloadError: unknown) {
      onError(downloadError instanceof Error ? downloadError.message : "Export CSV impossible.");
    } finally {
      setCsvLoading(false);
    }
  }

  async function saveCashAlertSettings(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      setAlertsSaving(true);
      setAlertsError("");
      try {
        const response = await apiFetch("/api/admin/cash-alert-settings", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({
            variance_threshold_xof: alertThresholdXof,
            variance_threshold_xaf: alertThresholdXaf,
            open_session_hours: Number(alertOpenHours),
            reason: alertChangeReason.trim(),
          }),
        });
        await ensureSuccess(response, "Enregistrement des alertes impossible.");
        const updatedSettings: CashAlertSettings = await response.json();
        if (cashAlerts) {
          setCashAlerts({
            ...cashAlerts,
            settings: updatedSettings,
          });
        }
        setAlertChangeReason("");
        setAlertsReloadVersion((version) => version + 1);
        onNotice("Les seuils d’alerte de caisse ont été enregistrés.");
      } catch (saveError: unknown) {
        setAlertsError(saveError instanceof Error ? saveError.message : "Enregistrement des alertes impossible.");
      } finally {
        setAlertsSaving(false);
      }
  }

  function openDepositOperations(
    row: AdminFinancialReport["operations"][number],
    statusFilter: AdminOperationStatusFilter,
    statusLabel: string,
  ) {
    onOpenOperations(
      {
        source_point_id: row.point_id,
        recorded_by: row.agent_id,
        created_start_date: appliedRange.startDate,
        created_end_date: appliedRange.endDate,
        description: `${row.point_name} · ${row.agent_name} · ${statusLabel}`,
      },
      statusFilter,
    );
  }

  function openPayoutOperations(row: AdminFinancialReport["payouts"][number]) {
    onOpenOperations(
      {
        destination_point_id: row.point_id,
        paid_by: row.agent_id,
        paid_start_date: appliedRange.startDate,
        paid_end_date: appliedRange.endDate,
        description: `${row.point_name} · ${row.agent_name} · paiements confirmés`,
      },
      "paid",
    );
  }

  return (
    <div className={styles.reportStack}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Rapport financier</h2>
          <p>Totaux par période, point, agent et devise. Les dates de rapport sont interprétées en UTC.</p>
        </div>
        <form
          className={styles.reportFilters}
          onSubmit={(event) => {
            event.preventDefault();
            void loadReport();
          }}
        >
          <label>Du<input onChange={(event) => setStartDate(event.target.value)} required type="date" value={startDate} /></label>
          <label>Au<input onChange={(event) => setEndDate(event.target.value)} required type="date" value={endDate} /></label>
          <label>Point de vente
            <select onChange={(event) => setPointFilter(event.target.value)} value={pointFilter}>
              <option value="">Tous les points</option>
              {points.map((point) => (
                <option key={point.id} value={point.id}>{point.name} · {point.city}</option>
              ))}
            </select>
          </label>
          <label>Agent
            <select onChange={(event) => setAgentFilter(event.target.value)} value={agentFilter}>
              <option value="">Tous les agents</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>{agent.full_name}</option>
              ))}
            </select>
          </label>
          <button className={styles.secondaryButton} disabled={loading} type="submit">
            <Search size={16} /> Appliquer
          </button>
          <button className={styles.primaryButton} disabled={loading || csvLoading || filtersUnapplied || !report} onClick={() => void downloadCsv()} type="button">
            <Download size={16} /> {csvLoading ? "Export en cours…" : "Exporter CSV"}
          </button>
        </form>
        {filtersUnapplied ? (
          <p className={styles.muted}>Appliquez les filtres modifiés avant d’exporter pour garder le même périmètre que le rapport.</p>
        ) : null}
      </section>
      <section aria-busy={alertsLoading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Alertes de caisse</h2>
          <p>Les alertes sont visibles ici pour les écarts dépassant les seuils et les sessions trop anciennes.</p>
        </div>
        {alertsLoading && !cashAlerts ? <p className={styles.muted}>Chargement des alertes…</p> : null}
        {alertsError ? <p className={styles.alert} role="alert">{alertsError}</p> : null}
        <div className={styles.cashAlertList}>
          {cashAlerts?.alerts.map((alert) => (
            <article className={styles.cashAlertCard} key={alert.id}>
              <div>
                <strong>
                  {alert.type === "open_session"
                    ? `Session ouverte depuis ${alert.elapsed_hours ?? 0} h`
                    : alert.type === "opening_variance"
                      ? "Écart à l’ouverture"
                      : "Écart à la clôture"}
                </strong>
                <span>{alert.point.name} · {alert.point.city} · {alert.currency}</span>
                <small>
                  {alert.opened_by.full_name} · ouverte le {new Date(alert.opened_at).toLocaleString("fr-FR")}
                </small>
              </div>
              <strong className={alert.type === "open_session" ? "" : styles.cashAlertAmount}>
                {alert.type === "open_session"
                  ? `${alert.elapsed_hours ?? 0} h ouverts · seuil ${alert.threshold ?? "0"} h`
                  : formatAmount(alert.amount ?? "0", alert.currency)}
              </strong>
            </article>
          ))}
          {cashAlerts && !cashAlerts.alerts.length ? (
            <p className={styles.cashAlertsClear}>Aucune alerte de caisse selon les seuils actuels.</p>
          ) : null}
        </div>
        <form className={styles.cashAlertSettings} onSubmit={(event) => void saveCashAlertSettings(event)}>
          <label>
            Seuil d’écart XOF (0 = tout écart)
            <input
              min="0"
              onChange={(event) => setAlertThresholdXof(event.target.value)}
              required
              step="0.01"
              type="number"
              value={alertThresholdXof}
            />
          </label>
          <label>
            Seuil d’écart XAF (0 = tout écart)
            <input
              min="0"
              onChange={(event) => setAlertThresholdXaf(event.target.value)}
              required
              step="0.01"
              type="number"
              value={alertThresholdXaf}
            />
          </label>
          <label>
            Alerter après (heures, 0 = désactivé)
            <input
              max="8760"
              min="0"
              onChange={(event) => setAlertOpenHours(event.target.value)}
              required
              step="1"
              type="number"
              value={alertOpenHours}
            />
          </label>
          <label className={styles.cashAlertReason}>
            Motif de la modification
            <input
              maxLength={500}
              minLength={3}
              onChange={(event) => setAlertChangeReason(event.target.value)}
              placeholder="Ex. tolérance adaptée à la procédure"
              required
              value={alertChangeReason}
            />
          </label>
          <button className={styles.secondaryButton} disabled={alertsSaving} type="submit">
            {alertsSaving ? "Enregistrement…" : "Enregistrer les seuils"}
          </button>
        </form>
        {cashAlerts?.settings.updated_at ? (
          <p className={styles.cashAlertUpdated}>
            Modifié par {cashAlerts.settings.updated_by?.full_name ?? "un administrateur"} le{" "}
            {new Date(cashAlerts.settings.updated_at).toLocaleString("fr-FR")}
          </p>
        ) : null}
      </section>
      <section aria-busy={loading} className={styles.panel}>
        <div className={styles.panelHeading}><h2>Dépôts, frais et statuts</h2></div>
        <div className={styles.reportTableWrap}>
          <table className={styles.reportTable}>
            <thead><tr><th>Point</th><th>Agent</th><th>Devise</th><th>Opérations</th><th>Payées</th><th>En attente</th><th>Annulées</th><th>Remboursées</th><th>Encaissé au dépôt</th><th>Frais</th></tr></thead>
            <tbody>
              {report?.operations.map((row) => (
                <tr key={`${row.point_id}-${row.agent_id}-${row.currency}`}>
                  <td>{row.point_name} · {row.city}</td><td>{row.agent_name}</td><td>{row.currency}</td>
                  <td>
                    <button className={styles.reportDrilldownButton} onClick={() => openDepositOperations(row, "all", "tous statuts")} type="button">
                      {row.operations}
                    </button>
                  </td>
                  <td><button className={styles.reportDrilldownButton} onClick={() => openDepositOperations(row, "paid", "payées")} type="button">{row.paid}</button></td>
                  <td><button className={styles.reportDrilldownButton} onClick={() => openDepositOperations(row, "awaiting_payout", "en attente")} type="button">{row.pending}</button></td>
                  <td><button className={styles.reportDrilldownButton} onClick={() => openDepositOperations(row, "cancelled", "annulées")} type="button">{row.cancelled}</button></td>
                  <td><button className={styles.reportDrilldownButton} onClick={() => openDepositOperations(row, "cancelled_refunded", "remboursées")} type="button">{row.refunded}</button></td>
                  <td>{formatAmount(row.cash_collected, row.currency)}</td><td>{formatAmount(row.fees, row.currency)}</td>
                </tr>
              ))}
              {loading && !report ? <tr><td colSpan={10}>Chargement du rapport…</td></tr> : null}
              {report && !report.operations.length ? <tr><td colSpan={10}>Aucun dépôt sur cette période.</td></tr> : null}
              {!loading && !report ? <tr><td colSpan={10}>Rapport indisponible. Vérifiez votre connexion puis réessayez.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><h2>Paiements confirmés</h2><p>Espèces et paiements Wave, par point de retrait et devise.</p></div>
        <div className={styles.reportTableWrap}>
          <table className={styles.reportTable}>
            <thead><tr><th>Point de retrait</th><th>Agent</th><th>Devise</th><th>Mode</th><th>Opérations</th><th>Montant payé</th></tr></thead>
            <tbody>
              {report?.payouts.map((row) => (
                <tr key={`${row.point_id}-${row.currency}-${row.payout_method}`}>
                  <td>{row.point_name} · {row.city}</td>
                  <td>{row.agent_name}</td>
                  <td>{row.currency}</td>
                  <td>{row.payout_method === "wave" ? "Wave" : "Espèces"}</td>
                  <td><button className={styles.reportDrilldownButton} onClick={() => openPayoutOperations(row)} type="button">{row.operations}</button></td>
                  <td><button className={styles.reportDrilldownButton} onClick={() => openPayoutOperations(row)} type="button">{formatAmount(row.paid_amount, row.currency)}</button></td>
                </tr>
              ))}
              {loading && !report ? <tr><td colSpan={6}>Chargement du rapport…</td></tr> : null}
              {report && !report.payouts.length ? <tr><td colSpan={6}>Aucun paiement sur cette période.</td></tr> : null}
              {!loading && !report ? <tr><td colSpan={6}>Rapport indisponible. Vérifiez votre connexion puis réessayez.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-busy={loading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Sessions de caisse</h2>
          <p>Relèves par agent, mouvements en espèces et écarts. Ouvrez une fiche pour consulter tous les détails.</p>
        </div>
        <div className={styles.cashReportList}>
          {report?.cash_sessions.map((cashSession) => (
            <article className={styles.cashReportCard} key={cashSession.id}>
              <div className={styles.cashReportHeading}>
                <div>
                  <h3>{cashSession.point.name}</h3>
                  <span>{cashSession.point.city} · {cashSession.currency}</span>
                </div>
                <span className={cashSession.closed_at ? styles.statusInactive : styles.statusActive}>
                  {cashSession.closed_at ? "Clôturée" : "En cours"}
                </span>
              </div>
              <div className={styles.cashReportSessionInfo}>
                <div>
                  <span>Ouverte par</span>
                  <strong>{cashSession.opened_by.full_name}</strong>
                  <small>{cashSession.opened_by.phone}</small>
                </div>
                <div>
                  <span>Ouverture</span>
                  <strong>{new Date(cashSession.opened_at).toLocaleString("fr-FR")}</strong>
                </div>
              </div>
              <div className={styles.cashReportSummary}>
                <div>
                  <span>Fonds d’ouverture</span>
                  <strong>{formatAmount(cashSession.opening_balance, cashSession.currency)}</strong>
                </div>
                <div>
                  <span>Dépôts espèces</span>
                  <strong>{formatAmount(cashSession.cash_deposits, cashSession.currency)}</strong>
                </div>
                <div>
                  <span>Sorties espèces</span>
                  <strong>{formatAmount(cashSession.cash_payouts, cashSession.currency)}</strong>
                </div>
              </div>
              {cashSession.opening_expected_balance !== null ? (
                <p className={styles.cashReportHandover}>
                  Clôture précédente : {formatAmount(cashSession.opening_expected_balance, cashSession.currency)}
                  <span> · Écart à la relève : {formatAmount(cashSession.opening_variance, cashSession.currency)}</span>
                </p>
              ) : null}
              <button
                className={styles.cashReportDetailsButton}
                onClick={() => setSelectedCashSession(cashSession)}
                type="button"
              >
                Voir les détails <ChevronRight aria-hidden="true" size={16} />
              </button>
            </article>
          ))}
          {loading && !report ? <p className={styles.muted}>Chargement des sessions de caisse…</p> : null}
          {report && !report.cash_sessions.length ? <p className={styles.muted}>Aucune session de caisse sur cette période.</p> : null}
          {!loading && !report ? <p className={styles.muted}>Rapport indisponible. Vérifiez votre connexion puis réessayez.</p> : null}
        </div>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><h2>Anciennes clôtures quotidiennes</h2><p>Historique des clôtures enregistrées avant la mise en place des sessions par agent.</p></div>
        <div className={styles.reportTableWrap}>
          <table className={styles.reportTable}>
            <thead><tr><th>Date</th><th>Point</th><th>Devise</th><th>Agent</th><th>Solde d’ouverture</th><th>Dépôts espèces</th><th>Paiements espèces</th><th>Ajustements nets</th><th>Solde théorique</th><th>Compté</th><th>Écart</th></tr></thead>
            <tbody>
              {report?.cash_closings.map((closing) => (
                <tr key={closing.id}>
                  <td>{closing.business_date}</td><td>{closing.point.name} · {closing.point.city}</td>
                  <td>{closing.currency}</td><td>{closing.closed_by.full_name}</td>
                  <td>{formatAmount(closing.opening_balance, closing.currency)}</td>
                  <td>{formatAmount(closing.cash_deposits, closing.currency)}</td>
                  <td>{formatAmount(closing.cash_payouts, closing.currency)}</td>
                  <td>
                    {formatAmount(closing.adjustment_total, closing.currency)}
                    {closing.adjustments.map((adjustment) => (
                      <small key={adjustment.id}>
                        {adjustment.direction === "in" ? "Entrée" : "Sortie"} · {formatAmount(adjustment.amount, closing.currency)} · {adjustment.reason}
                      </small>
                    ))}
                  </td>
                  <td>{formatAmount(closing.theoretical_balance, closing.currency)}</td>
                  <td>{formatAmount(closing.counted_balance, closing.currency)}</td>
                  <td>{formatAmount(closing.variance, closing.currency)}</td>
                </tr>
              ))}
              {loading && !report ? <tr><td colSpan={11}>Chargement du rapport…</td></tr> : null}
              {report && !report.cash_closings.length ? <tr><td colSpan={11}>Aucune clôture sur cette période.</td></tr> : null}
              {!loading && !report ? <tr><td colSpan={11}>Rapport indisponible. Vérifiez votre connexion puis réessayez.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Journal des actions sensibles</h2>
          <p>Qui a fait quoi, quand et pourquoi. La période suit les dates du rapport financier.</p>
        </div>
        <form
          className={styles.auditFilters}
          onSubmit={(event) => {
            event.preventDefault();
            setAuditOffset(0);
            setAppliedAuditSearch(auditSearch.trim());
          }}
        >
          <label className={styles.searchField}>
            <Search aria-hidden="true" size={16} />
            <input
              aria-label="Rechercher dans le journal d’audit"
              onChange={(event) => setAuditSearch(event.target.value)}
              placeholder="Action, agent, point, référence, motif…"
              type="search"
              value={auditSearch}
            />
          </label>
          <button className={styles.secondaryButton} disabled={auditLoading} type="submit">
            <Search size={16} /> Rechercher
          </button>
        </form>
        <p aria-live="polite" className={styles.adminOperationsRange}>
          {auditLoading
            ? "Actualisation du journal…"
            : `${auditTotal} action(s) sur la période`}
        </p>
        {auditError ? <p className={styles.alert} role="alert">{auditError}</p> : null}
        <div className={styles.list}>
          {auditEvents.map((event) => (
            <article className={styles.listRow} key={event.id}>
              <div>
                <strong>{event.action.replace(/_/g, " ")}</strong>
                <span>{event.actor.full_name} · {event.entity_type} · {event.entity_id ?? "—"}</span>
                <details className={styles.auditEventDetails}>
                  <summary>Voir les détails et le motif</summary>
                  {Object.keys(event.details).length ? (
                    <dl>
                      {Object.entries(event.details).map(([key, value]) => (
                        <div key={key}>
                          <dt>{key.replace(/_/g, " ")}</dt>
                          <dd>{typeof value === "object" && value !== null ? JSON.stringify(value) : String(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : <p>Aucun détail complémentaire n’a été enregistré.</p>}
                </details>
              </div>
              <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("fr-FR")}</time>
            </article>
          ))}
          {!auditLoading && !auditError && !auditEvents.length ? (
            <p className={styles.muted}>Aucune action sensible enregistrée sur cette période.</p>
          ) : null}
        </div>
        {auditTotal > OPERATIONS_PAGE_SIZE ? (
          <nav aria-label="Pagination du journal d’audit" className={styles.adminOperationsPagination}>
            <button
              className={styles.secondaryButton}
              disabled={auditLoading || auditOffset === 0}
              onClick={() => setAuditOffset((offset) => Math.max(0, offset - OPERATIONS_PAGE_SIZE))}
              type="button"
            >
              Précédent
            </button>
            <span>
              Page {Math.floor(auditOffset / OPERATIONS_PAGE_SIZE) + 1} sur{" "}
              {Math.ceil(auditTotal / OPERATIONS_PAGE_SIZE)}
            </span>
            <button
              className={styles.secondaryButton}
              disabled={auditLoading || auditOffset + OPERATIONS_PAGE_SIZE >= auditTotal}
              onClick={() => setAuditOffset((offset) => offset + OPERATIONS_PAGE_SIZE)}
              type="button"
            >
              Suivant
            </button>
          </nav>
        ) : null}
      </section>
      <AdminCashSessionDetailsDialog
        cashSession={selectedCashSession}
        onClose={() => setSelectedCashSession(null)}
      />
    </div>
  );
}

function AdminCashSessionDetailsDialog({
  cashSession,
  onClose,
}: {
  cashSession: CashSession | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (cashSession && !dialog.open) dialog.showModal();
    if (!cashSession && dialog.open) dialog.close();
  }, [cashSession]);

  return (
    <dialog
      aria-labelledby="admin-cash-session-title"
      className={styles.cashSessionDialog}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={dialogRef}
    >
      {cashSession ? (
        <div className={styles.cashSessionDialogContent}>
          <header className={styles.cashSessionDialogHeader}>
            <div>
              <p>FICHE DE CAISSE · {cashSession.currency}</p>
              <h2 id="admin-cash-session-title">{cashSession.point.name}</h2>
              <span>{cashSession.point.city} · Session {cashSession.id.slice(0, 8)}</span>
            </div>
            <span className={cashSession.closed_at ? styles.statusInactive : styles.statusActive}>
              {cashSession.closed_at ? "Clôturée" : "En cours"}
            </span>
            <button
              aria-label="Fermer les détails de session"
              className={styles.cashSessionDialogClose}
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </header>
          <section className={styles.cashSessionDialogSection}>
            <h3>Équipe et horaires</h3>
            <div className={styles.cashSessionDialogGrid}>
              <div><span>Ouverte par</span><strong>{cashSession.opened_by.full_name}</strong><small>{cashSession.opened_by.phone}</small></div>
              <div><span>Ouverture</span><strong>{new Date(cashSession.opened_at).toLocaleString("fr-FR")}</strong></div>
              <div><span>Fermée par</span><strong>{cashSession.closed_by?.full_name ?? "Session toujours active"}</strong></div>
              <div><span>Clôture</span><strong>{cashSession.closed_at ? new Date(cashSession.closed_at).toLocaleString("fr-FR") : "—"}</strong></div>
            </div>
          </section>
          <section className={styles.cashSessionDialogSection}>
            <h3>Rapprochement de caisse</h3>
            <div className={styles.cashSessionDialogGrid}>
              <div><span>Fonds compté à l’ouverture</span><strong>{formatAmount(cashSession.opening_balance, cashSession.currency)}</strong></div>
              <div>
                <span>Clôture précédente</span>
                <strong>
                  {cashSession.opening_expected_balance === null
                    ? "Première session"
                    : formatAmount(cashSession.opening_expected_balance, cashSession.currency)}
                </strong>
              </div>
              <div><span>Écart à la relève</span><strong>{formatAmount(cashSession.opening_variance, cashSession.currency)}</strong></div>
              <div><span>Dépôts espèces</span><strong>{formatAmount(cashSession.cash_deposits, cashSession.currency)}</strong></div>
              <div><span>Paiements et remboursements</span><strong>{formatAmount(cashSession.cash_payouts, cashSession.currency)}</strong></div>
              <div><span>Ajustements nets</span><strong>{cashSession.adjustment_total === null ? "—" : formatAmount(cashSession.adjustment_total, cashSession.currency)}</strong></div>
              <div><span>Solde théorique</span><strong>{cashSession.theoretical_balance === null ? "Session en cours" : formatAmount(cashSession.theoretical_balance, cashSession.currency)}</strong></div>
              <div><span>Compté à la clôture</span><strong>{cashSession.counted_balance === null ? "—" : formatAmount(cashSession.counted_balance, cashSession.currency)}</strong></div>
              <div><span>Écart à la clôture</span><strong>{cashSession.variance === null ? "—" : formatAmount(cashSession.variance, cashSession.currency)}</strong></div>
            </div>
          </section>
          <section className={styles.cashSessionDialogSection}>
            <h3>Ajustements motivés</h3>
            {cashSession.adjustments.length ? (
              <ul className={styles.cashReportAdjustments}>
                {cashSession.adjustments.map((adjustment) => (
                  <li key={adjustment.id}>
                    {adjustment.direction === "in" ? "Entrée" : "Sortie"} · {formatAmount(adjustment.amount, cashSession.currency)} · {adjustment.reason}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.cashSessionDialogEmpty}>Aucun ajustement enregistré pour cette session.</p>
            )}
          </section>
          <footer className={styles.cashSessionDialogFooter}>
            <button className={styles.primaryButton} onClick={onClose} type="button">Fermer</button>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}

function AgentOperationsPanel({
  items,
  limit,
  loading,
  offset,
  onApplyFilters,
  onConfirmRefund,
  onPageChange,
  onSearchChange,
  onStatusChange,
  search,
  statusFilter,
  total,
  fixedStatus,
}: {
  items: TransferOperation[];
  limit: number;
  loading: boolean;
  offset: number;
  onApplyFilters: (search: string, status: AgentOperationStatusFilter) => void;
  onConfirmRefund: (operation: TransferOperation) => void;
  onPageChange: (offset: number) => void;
  onSearchChange: (value: string) => void;
  onStatusChange: (status: AgentOperationStatusFilter) => void;
  search: string;
  statusFilter: AgentOperationStatusFilter;
  total: number;
  fixedStatus: TransferOperation["status"] | null;
}) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;
  const rangeStart = total ? offset + 1 : 0;
  const rangeEnd = Math.min(total, offset + items.length);

  return (
    <section aria-busy={loading} className={`${styles.panel} ${styles.agentHistoryPanel}`}>
      <div className={styles.adminOperationsHeading}>
        <div className={styles.panelHeading}>
          <h2>{fixedStatus ? "Paiements confirmés" : "Toutes les opérations"}</h2>
          <p>
            {fixedStatus
              ? "Retrouvez les transferts payés sur vos points de vente affectés."
              : "Consultez les opérations liées à vos points affectés, tous statuts confondus."}
          </p>
        </div>
        <span className={styles.adminOperationsTotal}>{total.toLocaleString("fr-FR")} opération(s)</span>
      </div>
      <form
        className={styles.adminOperationFilters}
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const selectedStatus = fixedStatus ?? agentStatusFilter(String(values.get("status") ?? "all"));
          onApplyFilters(String(values.get("search") ?? ""), selectedStatus);
        }}
      >
        <label className={styles.searchField}>
          <Search size={16} />
          <input
            aria-label="Rechercher une opération"
            autoComplete="off"
            maxLength={100}
            name="search"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Référence, nom ou point de vente"
            type="search"
            value={search}
          />
        </label>
        {fixedStatus ? (
          <span className={styles.agentHistoryFixedStatus}>Statut : {operationStatus(fixedStatus)}</span>
        ) : (
          <label className={styles.adminOperationStatusFilter}>État
            <select
              name="status"
              onChange={(event) => onStatusChange(agentStatusFilter(event.target.value))}
              value={statusFilter}
            >
              <option value="all">Tous les états</option>
              <option value="awaiting_payout">En attente de retrait</option>
              <option value="paid">Payé</option>
              <option value="cancelled">Annulé</option>
            </select>
          </label>
        )}
        <button className={styles.secondaryButton} disabled={loading} type="submit">
          <Search size={15} /> Rechercher
        </button>
      </form>
      <p aria-live="polite" className={styles.adminOperationsRange}>
        {loading
          ? "Actualisation des opérations…"
          : total
            ? `Affichage de ${rangeStart} à ${rangeEnd} sur ${total}.`
            : "Aucune opération trouvée."}
      </p>
      <div className={styles.adminOperationsList}>
        {items.map((operation) => (
          <article className={styles.adminOperationCard} key={operation.id}>
            <OperationDetails operation={operation} />
            <ReceiptDownloadButton
              endpoint={`/api/agent/operations/${encodeURIComponent(operation.id)}/receipt`}
              label={receiptActionLabel(operation.status)}
            />
            {operation.status === "cancelled_pending_refund" ? (
              <button
                className={styles.secondaryButton}
                onClick={() => {
                  const amount = operation.refund_amount ?? operation.amount_sent;
                  if (window.confirm(
                    `Confirmez-vous avoir remis physiquement ${formatAmount(amount, operation.source_currency)} à ${operation.sender_name} ?`,
                  )) {
                    onConfirmRefund(operation);
                  }
                }}
                type="button"
              >
                Confirmer le remboursement de {formatAmount(
                  operation.refund_amount ?? operation.amount_sent,
                  operation.source_currency,
                )}
              </button>
            ) : null}
          </article>
        ))}
        {!items.length ? (
          <p className={styles.muted}>
            {loading
              ? "Chargement des opérations…"
              : search.trim()
                ? "Aucune opération ne correspond à cette recherche."
                : fixedStatus
                  ? "Aucun paiement confirmé pour le moment."
                  : "Aucune opération n’est enregistrée pour vos points affectés."}
          </p>
        ) : null}
      </div>
      {total > limit ? (
        <nav aria-label="Pagination des opérations" className={styles.adminOperationsPagination}>
          <button
            className={styles.secondaryButton}
            disabled={loading || offset === 0}
            onClick={() => onPageChange(Math.max(0, offset - limit))}
            type="button"
          >
            Précédent
          </button>
          <span>Page {currentPage} sur {pageCount}</span>
          <button
            className={styles.secondaryButton}
            disabled={loading || offset + limit >= total}
            onClick={() => onPageChange(offset + limit)}
            type="button"
          >
            Suivant
          </button>
        </nav>
      ) : null}
    </section>
  );
}

function AgentAssignedPointsPanel({
  points,
  loading,
}: {
  points: PointSummary[];
  loading: boolean;
}) {
  return (
    <section aria-busy={loading} className={styles.panel}>
      <div className={styles.panelHeading}>
        <h2>Mes points affectés</h2>
        <p>Points de vente actuellement affectés à votre compte.</p>
      </div>
      <div className={styles.list}>
        {points.map((point) => (
          <article className={styles.listRow} key={point.id}>
            <div>
              <strong>{point.name}</strong>
              <span>{point.city} · {countryName(point.country_code)}</span>
            </div>
            <span className={point.active ? styles.statusActive : styles.statusInactive}>
              {point.active ? "Actif" : "Inactif"}
            </span>
          </article>
        ))}
        {!points.length ? (
          <p className={styles.muted}>
            {loading ? "Chargement des points affectés…" : "Aucun point ne vous est actuellement affecté."}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function AdminOperationsPanel({
  reportContext,
  items,
  limit,
  loading,
  offset,
  onApplyFilters,
  onCancel,
  onClearReportContext,
  onPageChange,
  onSearchChange,
  onStatusChange,
  search,
  statusFilter,
  total,
}: {
  reportContext: AdminOperationReportContext | null;
  items: AdminTransferOperation[];
  limit: number;
  loading: boolean;
  offset: number;
  onApplyFilters: (search: string, status: AdminOperationStatusFilter) => void;
  onCancel: (operationId: string, reason: string) => Promise<void>;
  onClearReportContext: () => void;
  onPageChange: (offset: number) => void;
  onSearchChange: (value: string) => void;
  onStatusChange: (status: AdminOperationStatusFilter) => void;
  search: string;
  statusFilter: AdminOperationStatusFilter;
  total: number;
}) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;
  const rangeStart = total ? offset + 1 : 0;
  const rangeEnd = Math.min(total, offset + items.length);

  return (
    <section aria-busy={loading} className={`${styles.panel} ${styles.adminOperationsPanel}`}>
      <div className={styles.adminOperationsHeading}>
        <div className={styles.panelHeading}>
          <h2>Suivi des transferts</h2>
          <p>Consultez chaque transfert, son statut, les agents concernés et son historique d’activité.</p>
        </div>
        <span className={styles.adminOperationsTotal}>{total} transfert(s)</span>
      </div>
      <form
        className={styles.adminOperationFilters}
        onSubmit={(event) => {
          event.preventDefault();
          onApplyFilters(search, statusFilter);
        }}
      >
        <label className={styles.searchField}>
          <Search aria-hidden="true" size={16} />
          <input
            aria-label="Rechercher un transfert"
            autoComplete="off"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Référence, nom, téléphone, agent, point…"
            type="search"
            value={search}
          />
        </label>
        <label className={styles.adminOperationStatusFilter}>
          Statut
          <select
            onChange={(event) => {
              const value = event.target.value;
              onStatusChange(value === "awaiting_payout" || value === "paid" || value === "cancelled"
                ? value
                : "all");
            }}
            value={statusFilter}
          >
            <option value="all">Tous les statuts</option>
            <option value="awaiting_payout">En attente de retrait</option>
            <option value="paid">Payés</option>
            <option value="cancelled">Annulés</option>
            <option value="cancelled_pending_refund">En attente de remboursement</option>
            <option value="cancelled_refunded">Remboursés</option>
          </select>
        </label>
        <button className={styles.secondaryButton} disabled={loading} type="submit">
          <Search size={16} /> Filtrer
        </button>
      </form>
      {reportContext ? (
        <div className={styles.reportContextBanner}>
          <span>Filtres du rapport : {reportContext.description ?? "période sélectionnée"}.</span>
          <button onClick={onClearReportContext} type="button">Retirer ces filtres</button>
        </div>
      ) : null}
      <p aria-live="polite" className={styles.adminOperationsRange}>
        {loading
          ? "Actualisation des transferts…"
          : total
            ? `Affichage de ${rangeStart} à ${rangeEnd} sur ${total}`
            : "Aucun transfert ne correspond à ces critères."}
      </p>
      {items.length ? (
        <div className={styles.adminOperationsList}>
          {items.map((operation) => (
            <AdminOperationCard key={operation.id} onCancel={onCancel} operation={operation} />
          ))}
        </div>
      ) : null}
      {total > limit ? (
        <nav aria-label="Pagination des transferts" className={styles.adminOperationsPagination}>
          <button
            className={styles.secondaryButton}
            disabled={loading || offset === 0}
            onClick={() => onPageChange(Math.max(0, offset - limit))}
            type="button"
          >
            Précédent
          </button>
          <span>Page {currentPage} sur {pageCount}</span>
          <button
            className={styles.secondaryButton}
            disabled={loading || offset + limit >= total}
            onClick={() => onPageChange(offset + limit)}
            type="button"
          >
            Suivant
          </button>
        </nav>
      ) : null}
    </section>
  );
}

function AdminOperationCard({
  operation,
  onCancel,
}: {
  operation: AdminTransferOperation;
  onCancel: (operationId: string, reason: string) => Promise<void>;
}) {
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const payoutMethod = operation.payout_method === "wave"
    ? "Wave"
    : operation.payout_method === "cash" ? "Espèces" : "Non effectué";

  return (
    <article className={styles.adminOperationCard}>
      <OperationDetails operation={operation} />
      <ReceiptDownloadButton
        endpoint={`/api/admin/operations/${encodeURIComponent(operation.id)}/receipt`}
        label={receiptActionLabel(operation.status)}
      />
      <div className={styles.adminOperationActors}>
        <div>
          <span>Dépôt enregistré par</span>
          <strong>{operation.recorded_by.full_name}</strong>
          <small>{operation.recorded_by.phone}</small>
        </div>
        {operation.paid_by ? (
          <div>
            <span>Retrait confirmé par</span>
            <strong>{operation.paid_by.full_name}</strong>
            <small>{operation.paid_by.phone}</small>
          </div>
        ) : null}
        {operation.cancelled_by ? (
          <div>
            <span>Annulation effectuée par</span>
            <strong>{operation.cancelled_by.full_name}</strong>
            <small>{operation.cancelled_by.phone}</small>
          </div>
        ) : null}
        {operation.refunded_by ? (
          <div>
            <span>Remboursement confirmé par</span>
            <strong>{operation.refunded_by.full_name}</strong>
            <small>{operation.refunded_at ? new Date(operation.refunded_at).toLocaleString("fr-FR") : ""}</small>
          </div>
        ) : null}
      </div>
      {operation.status === "awaiting_payout" ? (
        <form
          className={styles.adminCancellationForm}
          onSubmit={async (event) => {
            event.preventDefault();
            setCancelling(true);
            try {
              await onCancel(operation.id, cancellationReason.trim());
              setCancellationReason("");
            } finally {
              setCancelling(false);
            }
          }}
        >
          <label>
            Motif obligatoire avant annulation
            <input
              maxLength={1000}
              minLength={3}
              onChange={(event) => setCancellationReason(event.target.value)}
              placeholder="Ex. erreur de saisie ou demande du client"
              required
              value={cancellationReason}
            />
          </label>
          <button
            className={styles.dangerButton}
            disabled={cancelling || cancellationReason.trim().length < 3}
            type="submit"
          >
            {cancelling ? "Annulation…" : "Annuler · remboursement à suivre"}
          </button>
        </form>
      ) : null}
      <details className={styles.adminOperationDetails}>
        <summary>Coordonnées, paiement et historique</summary>
        <div className={styles.adminOperationDetailsContent}>
          <dl className={styles.adminOperationFacts}>
            <div><dt>Téléphone expéditeur</dt><dd>{operation.sender_phone ?? "Non renseigné"}</dd></div>
            <div><dt>Téléphone bénéficiaire</dt><dd>{operation.recipient_phone ?? "Non renseigné"}</dd></div>
            <div><dt>Point de départ</dt><dd>{operation.source_point.name} · {operation.source_point.city}</dd></div>
            <div><dt>Point de retrait</dt><dd>{operation.destination_point.name} · {operation.destination_point.city}</dd></div>
            <div>
              <dt>Taux de change</dt>
              <dd>{operation.exchange_rate
                ? `1 ${operation.source_currency} = ${operation.exchange_rate} ${operation.destination_currency}`
                : "Non renseigné"}</dd>
            </div>
            <div><dt>Mode de remise</dt><dd>{payoutMethod}</dd></div>
            {operation.payout_reference ? (
              <div><dt>Référence Wave</dt><dd>{operation.payout_reference}</dd></div>
            ) : null}
            {operation.payout_method === "wave" ? (
              <div><dt>Supplément Wave</dt><dd>{formatAmount(operation.payout_fee_amount, operation.destination_currency)}</dd></div>
            ) : null}
            {operation.cancelled_at ? (
              <div><dt>Annulé le</dt><dd>{new Date(operation.cancelled_at).toLocaleString("fr-FR")}</dd></div>
            ) : null}
            {operation.cancellation_reason ? (
              <div><dt>Motif d’annulation</dt><dd>{operation.cancellation_reason}</dd></div>
            ) : null}
            {operation.refund_amount ? (
              <div><dt>Montant à rembourser</dt><dd>{formatAmount(operation.refund_amount, operation.source_currency)}</dd></div>
            ) : null}
            {operation.refunded_at ? (
              <div><dt>Remboursé le</dt><dd>{new Date(operation.refunded_at).toLocaleString("fr-FR")}</dd></div>
            ) : null}
          </dl>
          <section className={styles.adminOperationTimeline}>
            <h3>Historique d’activité</h3>
            {operation.events.length ? (
              <ol>
                {operation.events.map((event, index) => (
                  <li key={`${event.event_type}-${event.created_at}-${index}`}>
                    <span>{operationEventLabel(event.event_type)}</span>
                    <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("fr-FR")}</time>
                    <small>{event.actor.full_name} · {event.actor.phone}</small>
                    {event.reason ? <p>{event.reason}</p> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.muted}>Aucun événement détaillé n’a été enregistré pour ce transfert.</p>
            )}
          </section>
        </div>
      </details>
    </article>
  );
}

function AdminDashboard({
  stats,
  loading,
  onNavigate,
}: {
  stats: AdminDashboardStats | null;
  loading: boolean;
  onNavigate: (page: WorkspacePage) => void;
}) {
  if (!stats && loading) return null;
  if (!stats) {
    return <p className={styles.muted}>Les statistiques ne sont pas disponibles. Actualisez pour réessayer.</p>;
  }

  const statusItems = [
    { label: "En attente de retrait", value: stats.awaiting_payout, tone: "pending" },
    { label: "Payés", value: stats.paid_operations, tone: "paid" },
    { label: "Annulés", value: stats.cancelled_operations, tone: "cancelled" },
  ];

  return (
    <div className={styles.dashboardStack}>
      <section className={styles.dashboardWelcome}>
        <div>
          <p>TABLEAU DE BORD ADMINISTRATEUR</p>
          <h2>Vue claire sur votre réseau</h2>
          <span>Indicateurs calculés à partir des données enregistrées dans T‑Transfert.</span>
        </div>
        <div className={styles.dashboardWelcomeMeta}>
          <span>{stats.active_assignments} affectation(s) active(s)</span>
          <span>{stats.active_points} point(s) actif(s)</span>
        </div>
      </section>
      <div className={styles.dashboardMetrics}>
        <DashboardMetric label="Clients" value={stats.clients} icon={<UsersRound size={18} />} onClick={() => onNavigate("clients")} />
        <DashboardMetric label="Agents actifs" value={stats.agents} icon={<UserRound size={18} />} onClick={() => onNavigate("agents")} />
        <DashboardMetric label="Points actifs" value={stats.active_points} icon={<MapPin size={18} />} onClick={() => onNavigate("points")} />
        <DashboardMetric label="Transferts enregistrés" value={stats.total_operations} icon={<ReceiptText size={18} />} onClick={() => onNavigate("admin-operations")} />
      </div>
      <div className={styles.dashboardCharts}>
        <DailyOperationsChart data={stats.last_seven_days} />
        <OperationStatusChart total={stats.total_operations} items={statusItems} />
      </div>
      <section className={styles.dashboardShortcuts}>
        <div><strong>Accès rapide</strong><span>Gérez les éléments essentiels de votre réseau.</span></div>
        <button className={styles.secondaryButton} onClick={() => onNavigate("clients")} type="button"><UsersRound size={16} /> Clients</button>
        <button className={styles.secondaryButton} onClick={() => onNavigate("admin-operations")} type="button"><ReceiptText size={16} /> Transferts</button>
        <button className={styles.secondaryButton} onClick={() => onNavigate("agents")} type="button"><MapPin size={16} /> Affectations</button>
        <button className={styles.secondaryButton} onClick={() => onNavigate("pricing")} type="button"><BadgePercent size={16} /> Tarifs</button>
      </section>
    </div>
  );
}

function AgentDashboard({
  stats,
  loading,
  onNavigate,
}: {
  stats: AgentDashboardStats | null;
  loading: boolean;
  onNavigate: (page: WorkspacePage) => void;
}) {
  if (!stats && loading) return null;
  if (!stats) {
    return <p className={styles.muted}>Les statistiques de votre espace ne sont pas disponibles. Actualisez pour réessayer.</p>;
  }
  const statusItems = [
    { label: "En attente de retrait", value: stats.awaiting_payout, tone: "pending" },
    { label: "Payés", value: stats.paid_operations, tone: "paid" },
    { label: "Annulés", value: stats.cancelled_operations, tone: "cancelled" },
  ];

  return (
    <div className={styles.dashboardStack}>
      <section className={`${styles.dashboardWelcome} ${styles.agentWelcome}`}>
        <div>
          <p>ESPACE AGENT</p>
          <h2>Votre activité, en un coup d’œil</h2>
          <span>Statistiques complètes des opérations liées à vos points de vente actifs.</span>
        </div>
        <div className={styles.agentDashboardActions}>
          <button className={styles.dashboardPrimaryAction} onClick={() => onNavigate("operations")} type="button"><Plus size={17} /> Nouveau dépôt</button>
          <button className={styles.dashboardLightAction} onClick={() => onNavigate("payouts")} type="button"><QrCode size={17} /> Scanner un retrait</button>
        </div>
      </section>
      <div className={styles.dashboardMetrics}>
        <DashboardMetric label="Opérations totales" value={stats.total_operations} icon={<ReceiptText size={18} />} onClick={() => onNavigate("agent-operations")} />
        <DashboardMetric label="À traiter" value={stats.awaiting_payout} icon={<Clock3 size={18} />} onClick={() => onNavigate("payouts")} />
        <DashboardMetric label="Paiements confirmés" value={stats.paid_operations} icon={<TrendingUp size={18} />} onClick={() => onNavigate("agent-paid")} />
        <DashboardMetric label="Points affectés" value={stats.assigned_points} icon={<MapPin size={18} />} onClick={() => onNavigate("agent-points")} />
      </div>
      <div className={styles.dashboardCharts}>
        <DailyOperationsChart data={stats.last_seven_days} />
        <OperationStatusChart total={stats.total_operations} items={statusItems} />
      </div>
      <p className={styles.dashboardNote}>
        Les paiements Wave s’effectuent dans l’application Wave. Après l’envoi, enregistrez la référence ici pour garder une trace vérifiable.
      </p>
    </div>
  );
}

function DashboardMetric({
  label,
  value,
  icon,
  onClick,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className={styles.dashboardMetricIcon}>{icon}</span>
      <span className={styles.dashboardMetricLabel}>{label}</span>
      <strong>{value.toLocaleString("fr-FR")}</strong>
      {onClick ? <span className={styles.dashboardMetricLink}>Voir le détail <ChevronRight size={14} /></span> : null}
    </>
  );
  return onClick ? (
    <button className={styles.dashboardMetric} onClick={onClick} type="button">{content}</button>
  ) : (
    <article className={styles.dashboardMetric}>{content}</article>
  );
}

function DailyOperationsChart({
  data,
}: {
  data: AdminDashboardStats["last_seven_days"];
}) {
  const maximum = Math.max(1, ...data.map((point) => point.total));
  const plotHeight = 136;
  const baseline = 174;
  return (
    <section className={styles.dashboardChartCard}>
      <div className={styles.dashboardChartHeading}>
        <div><h3>Activité récente</h3><p>Nombre de transferts sur les 7 derniers jours</p></div>
        <span className={styles.chartPeriod}>7 jours</span>
      </div>
      <div className={styles.chartLegend}>
        <span><i className={styles.legendPaid} /> Payés</span>
        <span><i className={styles.legendPending} /> Autres statuts</span>
      </div>
      <svg aria-label="Graphique des transferts des sept derniers jours" className={styles.dailyChart} role="img" viewBox="0 0 680 220">
        <title>Transferts créés et payés par jour</title>
        {[0, 1, 2, 3].map((line) => {
          const y = baseline - (plotHeight / 3) * line;
          return <line key={line} x1="30" x2="660" y1={y} y2={y} className={styles.chartGridLine} />;
        })}
        {data.map((point, index) => {
          const x = 49 + index * 89;
          const totalHeight = (point.total / maximum) * plotHeight;
          const paidHeight = (point.paid / maximum) * plotHeight;
          const otherHeight = totalHeight - paidHeight;
          return (
            <g key={point.day}>
              {otherHeight > 0 ? <rect className={styles.chartOtherBar} height={otherHeight} rx="5" width="38" x={x} y={baseline - totalHeight} /> : null}
              {paidHeight > 0 ? <rect className={styles.chartPaidBar} height={paidHeight} rx="5" width="38" x={x} y={baseline - paidHeight} /> : null}
              <text className={styles.chartValue} textAnchor="middle" x={x + 19} y={Math.max(20, baseline - totalHeight - 8)}>{point.total || ""}</text>
              <text className={styles.chartDay} textAnchor="middle" x={x + 19} y="202">{formatDayLabel(point.day)}</text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}

function OperationStatusChart({
  total,
  items,
}: {
  total: number;
  items: { label: string; value: number; tone: string }[];
}) {
  return (
    <section className={styles.dashboardChartCard}>
      <div className={styles.dashboardChartHeading}>
        <div><h3>État des opérations</h3><p>Répartition selon le statut courant</p></div>
      </div>
      <div className={styles.statusChartTotal}><strong>{total.toLocaleString("fr-FR")}</strong><span>opérations au total</span></div>
      <div className={styles.statusChartRows}>
        {items.map((item) => {
          const percentage = total ? (item.value / total) * 100 : 0;
          return (
            <div className={styles.statusChartRow} key={item.label}>
              <div><span>{item.label}</span><strong>{item.value.toLocaleString("fr-FR")}</strong></div>
              <div aria-label={`${Math.round(percentage)} %`} className={styles.statusTrack}>
                <span className={styles[`statusFill_${item.tone}`]} style={{ width: `${percentage}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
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
  const { notification, dismiss } = useFeedbackNotification(cameraError, "");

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
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      <div className={styles.qrScannerHeader}>
        <div><p>PAIEMENT SÉCURISÉ</p><h2 id="agent-qr-title">Scanner le reçu</h2></div>
        <button aria-label="Fermer le scanner QR" className={styles.qrScannerClose} onClick={closeScanner} type="button">
          <X size={20} />
        </button>
      </div>
      <video aria-label="Aperçu de la caméra pour scanner le QR" autoPlay className={styles.qrScannerVideo} muted playsInline ref={videoRef} />
      <p className={styles.qrScannerHint}>Placez le QR du reçu dans le cadre. Le scan ne remplace pas la vérification de la pièce d’identité.</p>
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
  feeRules,
  loading,
  online,
  onNavigate,
  onSignOut,
  operations,
  page,
  pendingByCurrency,
  user,
}: {
  feeRules: FeeRule[];
  loading: boolean;
  online: boolean;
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
  const [historySearch, setHistorySearch] = useState("");
  const [appliedHistorySearch, setAppliedHistorySearch] = useState("");
  const [historyOperations, setHistoryOperations] = useState<TransferOperation[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [historyRetryVersion, setHistoryRetryVersion] = useState(0);
  const historyRequestId = useRef(0);
  const pendingOperations = operations.filter(
    (operation) => operation.status === "awaiting_payout" && operation.direction !== "sent",
  );
  const totalPendingCents = pendingByCurrency.XAF + pendingByCurrency.XOF;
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

  useEffect(() => {
    if (page !== "transfers") return;
    const requestId = ++historyRequestId.current;
    let active = true;

    async function loadHistory() {
      try {
        const parameters = new URLSearchParams({
          limit: String(OPERATIONS_PAGE_SIZE),
          offset: String(historyOffset),
        });
        if (appliedHistorySearch) parameters.set("search", appliedHistorySearch);
        const response = await apiFetch(`/api/client/transfers?${parameters.toString()}`);
        await ensureSuccess(response, "Recherche de l’historique impossible.");
        const result: ClientOperationsResponse = await response.json();
        if (active && requestId === historyRequestId.current) {
          setHistoryOperations(result.items);
          setHistoryTotal(result.total);
        }
      } catch (loadError: unknown) {
        if (active && requestId === historyRequestId.current) {
          setHistoryError(
            loadError instanceof Error
              ? loadError.message
              : "Chargement de l’historique impossible.",
          );
        }
      } finally {
        if (active && requestId === historyRequestId.current) setHistoryLoading(false);
      }
    }

    void loadHistory();
    return () => {
      active = false;
    };
  }, [appliedHistorySearch, historyOffset, historyRetryVersion, page]);

  function navigateTo(nextPage: ClientPage) {
    if (nextPage === "transfers") {
      setHistoryLoading(true);
      setHistoryError("");
    }
    onNavigate(nextPage);
  }

  function renderEmptyReceiptInfo() {
    return (
      <>
        <p className={styles.clientReceiptEyebrow}>VOTRE REÇU DE TRANSFERT</p>
        <h2>Aucun retrait en attente.</h2>
        <p>Vos transferts et reçus apparaîtront ici.</p>
        <button className={styles.clientTextButton} onClick={() => navigateTo("transfers")} type="button">
          Mes transferts <ArrowRight size={16} />
        </button>
      </>
    );
  }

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
          <span><strong>{user.full_name}</strong><small>Compte client</small></span>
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
                onClick={() => navigateTo(item.id)}
                type="button"
              >
                <Icon size={17} /> {item.label}
              </button>
            );
          })}
        </nav>
        <div className={styles.clientSidebarNote}>
          <ShieldCheck size={17} />
          <p>Les transferts envoyés ou reçus associés au numéro {user.phone} apparaissent dans votre historique.</p>
        </div>
        <button className={styles.clientSignOut} onClick={onSignOut} type="button">
          <LogOut size={16} /> Déconnexion
        </button>
      </aside>

      <section className={styles.clientMain}>
        {!online ? (
          <div className={styles.offlineBanner} role="status">
            Vous êtes hors ligne. Les reçus déjà affichés restent accessibles; les nouvelles recherches attendront le retour du réseau.
          </div>
        ) : null}
        <header className={styles.clientMobileTopbar}>
          <span aria-hidden="true" className={styles.clientMobileSpacer} />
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
            <span className={styles.clientRoleBadge}>Client</span>
          </div>
        </header>
        <div className={styles.clientContent}>
          <div className={styles.clientBanner}>
            <ShieldCheck size={17} />
            <span>Consultez l’historique de vos transferts et téléchargez vos reçus à tout moment.</span>
          </div>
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
                    <div className={styles.clientBalanceRow}>
                      <div className={styles.clientHeroStats}>
                        <div><strong>{showPendingAmounts ? formatCents(totalPendingCents, "FCFA") : "••••••"}</strong></div>
                      </div>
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
                    <span className={styles.clientBalanceHeading}>{pendingOperations.length} à retirer</span>
                  </div>
                </div>
              </section>

              <section
                className={`${styles.clientReceiptCard} ${activeReceipt ? "" : styles.clientReceiptCardEmpty}`}
                id="client-receipt-card"
              >
                <div className={styles.clientQrBox}>
                  <div className={styles.clientQrInner}>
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
                    <small>QR DU REÇU</small>
                  </div>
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
                      <ReceiptDownloadButton
                        endpoint={`/api/client/transfers/${encodeURIComponent(activeReceipt.id)}/receipt`}
                        label="Télécharger le reçu"
                      />
                      <button className={styles.clientTextButton} onClick={() => navigateTo("transfers")} type="button">
                        Voir tous mes transferts <ArrowRight size={16} />
                      </button>
                    </>
                  ) : (
                    renderEmptyReceiptInfo()
                  )}
                </div>
              </section>

              <div className={styles.clientQuickActions}>
                <button onClick={scrollToReceipt} type="button">
                  <span className={styles.quickIcon}><QrCode size={19} /></span><strong>Mon reçu</strong><small>Afficher le QR</small>
                </button>
                <button onClick={() => navigateTo("transfers")} type="button">
                  <span className={styles.quickIcon}><Clock3 size={19} /></span><strong>Transferts</strong><small>Voir l’historique</small>
                </button>
                <button onClick={() => onNavigate("pricing")} type="button">
                  <span className={styles.quickIcon}><BadgePercent size={19} /></span><strong>Tarifs</strong><small>Consulter les frais</small>
                </button>
                <button onClick={() => onNavigate("security")} type="button">
                  <span className={styles.quickIcon}><ShieldCheck size={19} /></span><strong>Sécurité</strong><small>Conseils du compte</small>
                </button>
              </div>

              {!activeReceipt ? (
                <div className={`${styles.clientReceiptInfo} ${styles.clientMobileEmptyReceiptInfo}`}>
                  {renderEmptyReceiptInfo()}
                </div>
              ) : null}

              {pendingOperations.length > 1 ? (
                <section className={styles.clientRecent}>
                  <div className={styles.clientSectionHeading}>
                    <div><p>À RETIRER</p><h2>Autres transferts en attente</h2></div>
                    <button className={styles.clientTextButton} onClick={() => navigateTo("transfers")} type="button">Tout voir <ArrowRight size={16} /></button>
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
                <span className={styles.clientCountBadge}>{historyTotal} transfert(s) envoyé(s) ou reçu(s)</span>
              </div>
              <form
                className={styles.clientHistorySearch}
                onSubmit={(event) => {
                  event.preventDefault();
                  setHistoryLoading(true);
                  setHistoryError("");
                  setHistoryOffset(0);
                  setAppliedHistorySearch(historySearch.trim());
                }}
              >
                <label className={styles.searchField}>
                  <Search aria-hidden="true" size={16} />
                  <input
                    aria-label="Rechercher dans l’historique"
                    onChange={(event) => setHistorySearch(event.target.value)}
                    placeholder="Référence, nom, téléphone, ville…"
                    type="search"
                    value={historySearch}
                  />
                </label>
                <button className={styles.secondaryButton} disabled={historyLoading} type="submit">
                  <Search size={16} /> Rechercher
                </button>
              </form>
              {historyError ? (
                <div className={styles.historyError} role="alert">
                  <span>{historyError}</span>
                  <button
                    onClick={() => {
                      setHistoryLoading(true);
                      setHistoryError("");
                      setHistoryRetryVersion((version) => version + 1);
                    }}
                    type="button"
                  >
                    Réessayer
                  </button>
                </div>
              ) : null}
              {historyLoading ? <p className={styles.loading}>Chargement de l’historique…</p> : null}
              {!historyLoading && !historyError ? (
                <OperationList
                  clientView
                  onShowQr={showReceipt}
                  operations={historyOperations}
                />
              ) : null}
              {historyTotal > OPERATIONS_PAGE_SIZE ? (
                <nav aria-label="Pagination de l’historique" className={styles.adminOperationsPagination}>
                  <button
                    className={styles.secondaryButton}
                    disabled={historyLoading || historyOffset === 0}
                    onClick={() => {
                      setHistoryLoading(true);
                      setHistoryOffset((offset) => Math.max(0, offset - OPERATIONS_PAGE_SIZE));
                    }}
                    type="button"
                  >
                    Précédent
                  </button>
                  <span>
                    Page {Math.floor(historyOffset / OPERATIONS_PAGE_SIZE) + 1} sur{" "}
                    {Math.ceil(historyTotal / OPERATIONS_PAGE_SIZE)}
                  </span>
                  <button
                    className={styles.secondaryButton}
                    disabled={historyLoading || historyOffset + OPERATIONS_PAGE_SIZE >= historyTotal}
                    onClick={() => {
                      setHistoryLoading(true);
                      setHistoryOffset((offset) => offset + OPERATIONS_PAGE_SIZE);
                    }}
                    type="button"
                  >
                    Suivant
                  </button>
                </nav>
              ) : null}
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
                <p>Les montants de l’accueil réunissent XAF et XOF à parité 1:1. Ils sont estimatifs; pour un retrait Wave, 1 % est déduit du montant remis.</p>
                <p>Les comptes clients créés manuellement pour les tests ne sont pas vérifiés par SMS. Ne partagez pas votre reçu avec une personne inconnue.</p>
              </div>
              <button className={styles.clientSignOut} onClick={onSignOut} type="button">
                <LogOut size={16} /> Se déconnecter
              </button>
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
          {clientView ? (
            <ReceiptDownloadButton
              endpoint={`/api/client/transfers/${encodeURIComponent(operation.id)}/receipt`}
              label="Télécharger le reçu"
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
      {clientView ? (
        <p className={styles.people}>
          {operation.direction === "sent"
            ? `Vous avez envoyé à ${operation.recipient_name}.`
            : `Envoyé par ${operation.sender_name}.`}
        </p>
      ) : (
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
      {clientView && operation.timeline?.length ? (
        <ol aria-label="Suivi du transfert" className={styles.clientTransferTimeline}>
          {operation.timeline.map((event) => (
            <li key={`${event.event_type}-${event.created_at}`}>
              <strong>{operationEventLabel(event.event_type)}</strong>
              <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("fr-FR")}</time>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function RecipientWhatsAppButton({
  operation,
  locale,
}: {
  operation: TransferOperation;
  locale: Locale;
}) {
  const recipientPhone = operation.recipient_phone;
  const qrReference = operation.qr_reference;
  if (!recipientPhone || !qrReference) return null;

  return (
    <button
      className={styles.secondaryButton}
      onClick={() => {
        const url = getWhatsAppInviteUrl(
          operation.recipient_name,
          recipientPhone,
          qrReference,
          locale,
        );
        window.open(url, "_blank", "noopener,noreferrer");
      }}
      type="button"
    >
      <MessageCircle size={17} />
      {locale === "fr" ? "Inviter le bénéficiaire sur WhatsApp" : "Invite the recipient on WhatsApp"}
    </button>
  );
}

function ReceiptDownloadButton({ endpoint, label }: { endpoint: string; label: string }) {
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { notification, dismiss } = useFeedbackNotification(error, "");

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
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      <button className={styles.receiptDownloadButton} disabled={loading} onClick={() => void loadReceipt()} type="button">
        <Download size={16} /> {loading ? "Préparation du reçu…" : label}
      </button>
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
  const { notification, dismiss } = useFeedbackNotification(qrError, "");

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
      width: 360,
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
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      <div className={styles.receiptActions}>
        <p>Format ticket thermique · largeur 80 mm</p>
        <button className={styles.primaryButton} disabled={qrPending} onClick={() => window.print()} type="button">
          <Printer size={17} /> {qrPending ? "Préparation du QR…" : "Télécharger en PDF ou imprimer"}
        </button>
        <small>Dans la fenêtre d’impression, choisissez une imprimante thermique 80 mm ou « Enregistrer au format PDF ».</small>
        <button
          aria-label="Fermer l’aperçu du reçu"
          className={styles.receiptDialogClose}
          onClick={onClose}
          title="Fermer"
          type="button"
        >
          <X aria-hidden="true" size={20} />
        </button>
      </div>
      <article className={styles.thermalReceipt}>
        <header className={styles.thermalBrand}>
          <span className={styles.thermalBrandSeal}>T</span>
          <div><strong>T TRANSFERT</strong><small>SÉNÉGAL · TCHAD</small></div>
        </header>
        <h2 id="thermal-receipt-title" className={styles.thermalReceiptTitle}>
          {receipt.status === "paid"
            ? "REÇU DE PAIEMENT"
            : receipt.status === "cancelled" ? "REÇU DE TRANSFERT ANNULÉ" : "REÇU DE DÉPÔT"}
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
            <Image alt="QR à présenter au point de retrait" height={360} src={qrDataUrl} unoptimized width={360} />
            <small>Référence de retrait · pièce d’identité obligatoire</small>
          </div>
        ) : null}
        <footer className={styles.thermalReceiptFooter}>
          <p>Merci d’avoir choisi T Transfert.</p>
          <small>Conservez ce reçu comme preuve de l’opération.</small>
        </footer>
      </article>
    </dialog>
  );
}
