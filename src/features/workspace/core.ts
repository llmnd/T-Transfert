import { apiFetch } from "@/lib/api";
import { type Locale } from "@/lib/types";

export type UserRole = "admin" | "agent" | "client";

export type Theme = "dark" | "light";

export const PUBLIC_APP_URL = "https://t-transfert.fisafigroupe.com";

export type WorkspaceUser = {
  id: string;
  full_name: string;
  phone: string;
  role: UserRole;
  address?: string | null;
  country_code?: CountryCode | null;
  city?: string | null;
};

export type SessionResponse = {
  user: WorkspaceUser;
  csrf_token: string;
};

export type WorkspacePage = "dashboard" | "overview" | "accounts" | "clients" | "points" | "agents" | "pricing" | "operations" | "payouts" | "admin-operations" | "agent-operations" | "agent-paid" | "agent-points" | "cash-session" | "financial-reports" | "transfers" | "security";

export type ClientPage = "overview" | "transfers" | "pricing" | "security";

export type CountryCode = "SN" | "TD";

export type CurrencyCode = "XOF" | "XAF";

export const EMPTY_POINTS: PointSummary[] = [];

export type PointSummary = {
  id: string;
  name: string;
  city: string;
  country_code: CountryCode;
  active: boolean;
};

export type AdminPointSummary = PointSummary & {
  active_cash_session: CashSession | null;
};

export type AdminLiquidityForecast = {
  point: PointSummary;
  currency: CurrencyCode;
  balance: string;
  average_daily_net_outflow: string;
  estimated_days_remaining: string;
  recommended_replenishment: string;
  observed_days: number;
  history_days: number;
  severity: "critical" | "watch";
};

export type AgentSummary = {
  id: string;
  full_name: string;
  phone: string;
  role: "agent";
  address?: string | null;
  country_code?: CountryCode | null;
  city?: string | null;
};

export type ClientSummary = {
  id: string;
  full_name: string;
  phone: string;
  role: "client";
};

export type AgentAssignment = {
  point_id: string;
  agent_id: string;
  agent_name: string;
  agent_phone: string;
  point: PointSummary;
  assigned_at: string;
};

export type FeeRule = {
  source_country: CountryCode;
  destination_country: CountryCode;
  fee_percent: string;
  exchange_rate: string | null;
  active: boolean;
};

export type PayoutMethod = "cash" | "wave";

export type AgentPoints = {
  assigned_points: PointSummary[];
  available_destinations: PointSummary[];
};

export type AdminDashboardStats = {
  clients: number;
  agents: number;
  active_points: number;
  active_assignments: number;
  total_operations: number;
  awaiting_payout: number;
  paid_operations: number;
  cancelled_operations: number;
  last_seven_days: { day: string; total: number; paid: number }[];
  daily_operations: { day: string; total: number; paid: number }[];
  period_comparisons: {
    days: 7 | 30 | 90;
    total: number;
    paid: number;
    previous_total: number;
    previous_paid: number;
  }[];
  liquidity_forecasts: AdminLiquidityForecast[];
};

export type AgentDashboardStats = {
  assigned_points: number;
  total_operations: number;
  awaiting_payout: number;
  paid_operations: number;
  cancelled_operations: number;
  last_seven_days: { day: string; total: number; paid: number }[];
};

export type TransferOperation = {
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
  qr_verified?: boolean;
  refund_amount: string | null;
  refunded_by: AdminOperationActor | null;
  refunded_at: string | null;
};

export type ClientTransferTimelineEvent = {
  event_type: "deposit_recorded" | "payout_confirmed" | "operation_cancelled" | "refund_confirmed";
  created_at: string;
};

export type AdminOperationActor = {
  id: string;
  full_name: string;
  phone: string;
};

export type AdminOperationEvent = {
  event_type: string;
  reason: string | null;
  created_at: string;
  actor: AdminOperationActor;
};

export type AdminTransferOperation = TransferOperation & {
  sender_phone: string | null;
  recipient_phone: string | null;
  recorded_by: AdminOperationActor;
  paid_by: AdminOperationActor | null;
  cancelled_by: AdminOperationActor | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  events: AdminOperationEvent[];
};

export type CashClosingAdjustment = {
  id: string;
  direction: "in" | "out";
  amount: string;
  reason: string;
  created_at: string;
};

export type CashClosing = {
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

export type CashSession = {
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

export type CashSessionStatus = {
  active_session: CashSession | null;
  last_closed_session: CashSession | null;
  history: CashSession[];
};

export type CashSessionPreview = {
  cash_deposits: string;
  cash_payouts: string;
  wave_payouts: string;
  adjustment_total: string;
  theoretical_balance: string;
  currency: CurrencyCode;
};

export type AdminFinancialReport = {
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

export type AuditEvent = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor: AdminOperationActor;
};

export type CashAlert = {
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

export type CashAlertSettings = {
  variance_threshold_xof: string;
  variance_threshold_xaf: string;
  open_session_hours: number;
  updated_at: string | null;
  updated_by: AdminOperationActor | null;
};

export type CashAlertsResponse = {
  settings: CashAlertSettings;
  alerts: CashAlert[];
};

export type ClientOperationsResponse = {
  items: TransferOperation[];
  total: number;
  limit: number;
  offset: number;
};

export type AdminOperationReportContext = {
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

export type DepositRequestPayload = {
  sender_name: string;
  sender_phone: string | null;
  recipient_name: string;
  recipient_phone: string;
  amount_sent: string;
  sender_pays_fee: boolean;
  source_point_id: string;
  destination_point_id: string;
};

export type PendingDepositRequest = {
  key: string;
  payload: DepositRequestPayload;
};

export function getWhatsAppInviteUrl(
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

export type AdminOperationsResponse = {
  items: AdminTransferOperation[];
  total: number;
  limit: number;
  offset: number;
};

export type AdminOperationStatusFilter = "all" | TransferOperation["status"];

export type AgentOperationsResponse = {
  items: TransferOperation[];
  total: number;
  limit: number;
  offset: number;
};

export type AgentOperationStatusFilter = "all" | TransferOperation["status"];

export const OPERATIONS_PAGE_SIZE = 25;

export type TransferReceipt = TransferOperation & {
  sender_phone: string | null;
  recipient_phone: string | null;
  recipient_signature_data_url: string | null;
};

export type TransferPreview = {
  feeCents: bigint;
  collectionCents: bigint;
  cashReceiveCents: bigint;
  waveFeeCents: bigint;
  waveReceiveCents: bigint | null;
};

export interface AuthWorkspaceProps {
  initialLocale: Locale;
}

export function responseMessage(payload: unknown, fallback: string): string {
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

export function requestErrorMessage(error: unknown, fallback: string, locale: Locale): string {
  if (error instanceof TypeError && error.message === "Failed to fetch") {
    return locale === "fr"
      ? "Le service est momentanément indisponible. Vérifiez votre connexion et réessayez."
      : "The service is temporarily unavailable. Check your connection and try again.";
  }
  return error instanceof Error ? error.message : fallback;
}

export async function readSession(response: Response): Promise<SessionResponse> {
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

export async function ensureSuccess(response: Response, fallback: string): Promise<void> {
  if (response.ok) return;
  const payload: unknown = await response.json();
  throw new Error(responseMessage(payload, fallback));
}

export async function fetchJson<T>(path: string, fallback: string): Promise<T> {
  const response = await apiFetch(path);
  await ensureSuccess(response, fallback);
  return response.json();
}

export async function fetchAdminReportData(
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

export function formatAmount(value: string, currency: CurrencyCode): string {
  const cents = parseScaledDecimal(value, 2);
  if (cents === null) throw new Error("Montant reçu invalide.");
  return formatCents(cents, currency);
}

export function parseScaledDecimal(
  value: string | null | undefined,
  scale: number,
): bigint | null {
  if (typeof value !== "string") return null;
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(value.trim());
  if (!match || (match[3]?.length ?? 0) > scale) return null;
  const fraction = (match[3] ?? "").padEnd(scale, "0");
  return BigInt(`${match[1]}${match[2]}${fraction}`);
}

export function formatCents(cents: bigint, currency: CurrencyCode | "FCFA"): string {
  const hundred = BigInt(100);
  const negative = cents < BigInt(0);
  const absoluteCents = negative ? -cents : cents;
  const whole = (absoluteCents / hundred).toLocaleString("fr-FR");
  const fraction = (absoluteCents % hundred).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole},${fraction} ${currency}`;
}

export function calculateWaveFeeCents(amount: string, exchangeRate: string | null): bigint | null {
  if (!exchangeRate) return null;
  const amountCents = parseScaledDecimal(amount, 2);
  const rate = parseScaledDecimal(exchangeRate, 8);
  if (amountCents === null || rate === null) return null;
  const numerator = amountCents * rate * BigInt(10000);
  const denominator = BigInt(100000000000000);
  return (numerator + denominator / BigInt(2)) / denominator;
}

export function calculatePreview(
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

export function formatDayLabel(day: string): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short" })
    .format(new Date(`${day}T12:00:00`))
    .replace(".", "");
}

export function countryName(code: CountryCode): string {
  return code === "SN" ? "Sénégal" : "Tchad";
}

export const phoneCountryDetails: Record<CountryCode, { callingCode: string; nationalDigits: number; placeholder: string }> = {
  SN: { callingCode: "+221", nationalDigits: 9, placeholder: "77 000 00 00" },
  TD: { callingCode: "+235", nationalDigits: 8, placeholder: "66 00 00 00" },
};

export function internationalPhoneNumber(value: string, country: CountryCode): string {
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

export function currencyForCountry(code: CountryCode): CurrencyCode {
  return code === "SN" ? "XOF" : "XAF";
}

export function operationStatus(status: TransferOperation["status"]): string {
  if (status === "awaiting_payout") return "En attente de retrait";
  if (status === "paid") return "Payé";
  if (status === "cancelled_pending_refund") return "Annulé · remboursement en attente";
  if (status === "cancelled_refunded") return "Annulé · remboursé";
  return "Annulé";
}

export function receiptActionLabel(status: TransferOperation["status"]): string {
  if (status === "paid") return "Générer le reçu de paiement";
  if (status.startsWith("cancelled")) return "Générer le reçu du transfert annulé";
  return "Générer le reçu de dépôt";
}

export function agentStatusFilter(value: string): AgentOperationStatusFilter {
  if (value === "awaiting_payout" || value === "paid" || value === "cancelled") return value;
  return "all";
}

export function operationEventLabel(eventType: string): string {
  if (eventType === "deposit_recorded") return "Dépôt enregistré";
  if (eventType === "payout_confirmed") return "Retrait confirmé";
  return eventType.replace(/_/g, " ");
}

export type FeedbackNotification = {
  id: number;
  kind: "success" | "error";
  message: string;
};
