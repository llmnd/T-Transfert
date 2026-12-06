"use client";

import {
  EMPTY_POINTS,
  OPERATIONS_PAGE_SIZE,
  calculatePreview,
  countryName,
  currencyForCountry,
  ensureSuccess,
  fetchJson,
  formatAmount,
  formatCents,
  getWhatsAppInviteUrl,
  internationalPhoneNumber,
  parseScaledDecimal,
  phoneCountryDetails,
  responseMessage,
  type AdminDashboardStats,
  type AdminOperationReportContext,
  type AdminOperationStatusFilter,
  type AdminOperationsResponse,
  type AdminPointSummary,
  type AdminTransferOperation,
  type AgentAssignment,
  type AgentDashboardStats,
  type AgentOperationStatusFilter,
  type AgentOperationsResponse,
  type AgentPoints,
  type AgentSummary,
  type ClientSummary,
  type CountryCode,
  type CurrencyCode,
  type FeeRule,
  type PayoutMethod,
  type PendingDepositRequest,
  type SessionResponse,
  type Theme,
  type TransferOperation,
  type WorkspacePage,
  type WorkspaceUser,
} from "@/features/workspace/core";
import { FeedbackNotificationView, ThemeToggle } from "@/features/workspace/ui";
import {
  AdminFinancialReportsPanel,
  AgentCashSessionPanel,
} from "@/features/workspace/staff/cash-panels";
import {
  AdminOperationsPanel,
  AgentAssignedPointsPanel,
  AgentOperationsPanel,
  OperationSuccessDialog,
  type OperationSuccessConfirmation,
} from "@/features/workspace/staff/operations-panels";
import { AgentLocationFields } from "@/features/workspace/staff/agent-location-fields";
import {
  AccountProfileDialog,
  AdminAccountManagementPanel,
  type AdminAccountUpdate,
  type AdminAccountUpdateResult,
  type ProfileUpdate,
} from "@/features/workspace/staff/account-panels";
import { AdminDashboard, AgentDashboard } from "@/features/workspace/staff/dashboards";
import {
  AgentQrScanner,
  PayoutConfirmationForm,
} from "@/features/workspace/staff/payout-components";
import { ClientWorkspace } from "@/features/workspace/client/client-workspace";
import {
  OperationDetails,
  ReceiptDownloadButton,
  TransferCompactSummary,
} from "@/features/workspace/transfers/transfer-components";
import { useFeedbackNotification, useOnlineStatus } from "@/features/workspace/hooks";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BadgePercent,
  Building2,
  Camera,
  ChevronRight,
  Clock3,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { type Locale } from "@/lib/types";
import styles from "@/features/workspace/styles";

export function SecureWorkspace({
  user,
  csrfToken,
  initialLocale,
  onSignedOut,
  onUserUpdated,
  onCsrfTokenUpdated,
  onToggleTheme,
  theme,
}: {
  user: WorkspaceUser;
  csrfToken: string;
  initialLocale: Locale;
  onSignedOut: () => void;
  onUserUpdated: (user: WorkspaceUser) => void;
  onCsrfTokenUpdated: (csrfToken: string) => void;
  onToggleTheme: () => void;
  theme: Theme;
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
  const [adminUsers, setAdminUsers] = useState<WorkspaceUser[]>([]);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [assignments, setAssignments] = useState<AgentAssignment[]>([]);
  const [editingAssignmentAgentId, setEditingAssignmentAgentId] = useState<string | null>(null);
  const [editingPointNameId, setEditingPointNameId] = useState<string | null>(null);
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
  const [adminOperationStatus, setAdminOperationStatus] =
    useState<AdminOperationStatusFilter>("all");
  const [adminOperationReportContext, setAdminOperationReportContext] =
    useState<AdminOperationReportContext | null>(null);
  const [agentHistoryOperations, setAgentHistoryOperations] = useState<TransferOperation[]>([]);
  const [agentHistoryTotal, setAgentHistoryTotal] = useState(0);
  const [agentHistoryOffset, setAgentHistoryOffset] = useState(0);
  const [agentHistoryLoading, setAgentHistoryLoading] = useState(false);
  const [agentHistorySearch, setAgentHistorySearch] = useState("");
  const [agentHistoryStatus, setAgentHistoryStatus] =
    useState<AgentOperationStatusFilter>("all");
  const [focusedAgentOperationId, setFocusedAgentOperationId] = useState<string | null>(null);
  const adminOperationsRequestId = useRef(0);
  const agentHistoryRequestId = useRef(0);
  const [teamPhoneCountry, setTeamPhoneCountry] = useState<CountryCode>("SN");
  const [teamAgentLocationFormVersion, setTeamAgentLocationFormVersion] = useState(0);
  const [teamRole, setTeamRole] = useState<"admin" | "agent">("agent");
  const [assignmentAgentId, setAssignmentAgentId] = useState("");
  const [assignmentPointId, setAssignmentPointId] = useState("");
  const [clientPhoneCountry, setClientPhoneCountry] = useState<CountryCode>("TD");
  const [depositReceiptId, setDepositReceiptId] = useState<string | null>(null);
  const [depositWhatsAppUrl, setDepositWhatsAppUrl] = useState<string | null>(null);
  const [operationConfirmation, setOperationConfirmation] =
    useState<OperationSuccessConfirmation | null>(null);
  const [scannedOperation, setScannedOperation] = useState<TransferOperation | null>(null);
  const [scannedPayoutReference, setScannedPayoutReference] = useState<string | null>(null);
  const [payoutError, setPayoutError] = useState("");
  const [scannedPayoutDialogOpen, setScannedPayoutDialogOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrLookupError, setQrLookupError] = useState("");
  const [qrLookupLoading, setQrLookupLoading] = useState(false);
  const scannedPayoutDialogRef = useRef<HTMLDialogElement>(null);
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

  useEffect(() => {
    const dialog = scannedPayoutDialogRef.current;
    if (!dialog) return;
    if (scannedPayoutDialogOpen && scannedOperation && !dialog.open) {
      dialog.showModal();
    }
    if ((!scannedPayoutDialogOpen || !scannedOperation) && dialog.open) {
      dialog.close();
    }
  }, [scannedOperation, scannedPayoutDialogOpen]);

  const navigation: { id: WorkspacePage; label: string; icon: typeof Home }[] =
    user.role === "admin"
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
          const [
            loadedPoints,
            loadedAgents,
            loadedClients,
            loadedAssignments,
            loadedFeeRules,
            loadedStats,
            loadedUsers,
          ] = await Promise.all([
            fetchJson<AdminPointSummary[]>("/api/admin/points", "Chargement des points impossible."),
            fetchJson<AgentSummary[]>("/api/admin/agents", "Chargement des agents impossible."),
            fetchJson<ClientSummary[]>("/api/admin/clients", "Chargement des clients impossible."),
            fetchJson<AgentAssignment[]>(
              "/api/admin/point-agents",
              "Chargement des affectations impossible.",
            ),
            fetchJson<FeeRule[]>("/api/admin/fee-rules", "Chargement des tarifs impossible."),
            fetchJson<AdminDashboardStats>(
              "/api/admin/dashboard",
              "Chargement des statistiques impossible.",
            ),
            fetchJson<WorkspaceUser[]>(
              "/api/admin/users",
              "Chargement des comptes impossible.",
            ),
          ]);
          if (active) {
            setPoints(loadedPoints);
            setAgents(loadedAgents);
            setClients(loadedClients);
            setAssignments(loadedAssignments);
            setFeeRules(loadedFeeRules);
            setAdminStats(loadedStats);
            setAdminUsers(loadedUsers);
          }
        } else if (user.role === "agent") {
          const [loadedPoints, loadedOperations, loadedFees, loadedStats] = await Promise.all([
            fetchJson<AgentPoints>("/api/agent/points", "Chargement des points de vente impossible."),
            fetchJson<{ items: TransferOperation[] }>(
              "/api/agent/operations",
              "Chargement des opérations impossible.",
            ),
            fetchJson<FeeRule[]>("/api/fees", "Chargement des tarifs impossible."),
            fetchJson<AgentDashboardStats>(
              "/api/agent/dashboard",
              "Chargement des statistiques impossible.",
            ),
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
        if (active)
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Chargement des données impossible.",
          );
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
        setError(
          operationsError instanceof Error
            ? operationsError.message
            : "Chargement des transferts impossible.",
        );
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
      const response = await apiFetch(
        `/api/agent/operations/history?${parameters.toString()}`,
      );
      await ensureSuccess(response, "Chargement des opérations impossible.");
      const result: AgentOperationsResponse = await response.json();
      if (requestId !== agentHistoryRequestId.current) return;
      setAgentHistoryOperations(result.items);
      setAgentHistoryTotal(result.total);
      setAgentHistoryOffset(result.offset);
    } catch (historyError: unknown) {
      if (requestId === agentHistoryRequestId.current) {
        setError(
          historyError instanceof Error
            ? historyError.message
            : "Chargement des opérations impossible.",
        );
      }
    } finally {
      if (requestId === agentHistoryRequestId.current) setAgentHistoryLoading(false);
    }
  }

  function navigateAgentHistory(nextPage: "agent-operations" | "agent-paid") {
    const statusFilter: AgentOperationStatusFilter =
      nextPage === "agent-paid" ? "paid" : "all";
    setFocusedAgentOperationId(null);
    setAgentHistorySearch("");
    setAgentHistoryStatus(statusFilter);
    setPage(nextPage);
    void loadAgentHistory(0, "", statusFilter);
  }

  function openRecentAgentOperation(operation: TransferOperation) {
    setRecentOperationsOpen(false);
    setFocusedAgentOperationId(operation.id);
    setAgentHistorySearch(operation.receipt_number);
    setAgentHistoryStatus("all");
    setPage("agent-operations");
    setNotice("");
    setError("");
    void loadAgentHistory(0, operation.receipt_number, "all");
  }

  async function cancelAdminOperation(operationId: string, reason: string) {
    setError("");
    try {
      const response = await apiFetch(
        `/api/admin/operations/${encodeURIComponent(operationId)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({ reason }),
        },
      );
      await ensureSuccess(response, "L’annulation du transfert a échoué.");
      setNotice(
        "Transfert annulé. Le montant reste dans la caisse jusqu’au remboursement physique.",
      );
      await loadAdminOperations(
        adminOperationsOffset,
        adminOperationSearch,
        adminOperationStatus,
      );
    } catch (cancelError: unknown) {
      setError(
        cancelError instanceof Error
          ? cancelError.message
          : "L’annulation du transfert a échoué.",
      );
    }
  }

  async function confirmAgentRefund(operationId: string, amount: string) {
    setError("");
    try {
      const response = await apiFetch(
        `/api/agent/operations/${encodeURIComponent(operationId)}/refund`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({ amount, refund_confirmed: true }),
        },
      );
      await ensureSuccess(response, "La confirmation du remboursement a échoué.");
      setNotice("Remboursement physique confirmé et enregistré dans la caisse.");
      await loadAgentHistory(agentHistoryOffset, agentHistorySearch, agentHistoryStatus);
      setReloadVersion((version) => version + 1);
    } catch (refundError: unknown) {
      setError(
        refundError instanceof Error
          ? refundError.message
          : "La confirmation du remboursement a échoué.",
      );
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
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : "La déconnexion a échoué.",
      );
    }
  }

  async function saveOwnProfile(profile: ProfileUpdate): Promise<WorkspaceUser> {
    const response = await apiFetch("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(profile),
    });
    await ensureSuccess(response, "La mise à jour du profil a échoué.");
    const updatedUser: WorkspaceUser = await response.json();
    onUserUpdated(updatedUser);
    return updatedUser;
  }

  async function changeOwnPassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const response = await apiFetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
    await ensureSuccess(response, "Le changement de mot de passe a échoué.");
    const session: SessionResponse = await response.json();
    onUserUpdated(session.user);
    onCsrfTokenUpdated(session.csrf_token);
  }

  async function updateManagedAccount(
    userId: string,
    update: AdminAccountUpdate,
  ): Promise<AdminAccountUpdateResult> {
    const response = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(update),
    });
    await ensureSuccess(response, "La mise à jour du compte a échoué.");
    const updatedUser: AdminAccountUpdateResult = await response.json();
    setAdminUsers((current) =>
      current.map((account) => (account.id === updatedUser.id ? updatedUser : account)),
    );
    const updatedAgent: AgentSummary = {
      id: updatedUser.id,
      full_name: updatedUser.full_name,
      phone: updatedUser.phone,
      role: "agent",
      address: updatedUser.address,
      country_code: updatedUser.country_code,
      city: updatedUser.city,
    };
    setAgents((current) => {
      if (updatedUser.role !== "agent") {
        return current.filter((agent) => agent.id !== updatedUser.id);
      }
      return current.some((agent) => agent.id === updatedUser.id)
        ? current.map((agent) => (agent.id === updatedUser.id ? updatedAgent : agent))
        : [...current, updatedAgent];
    });
    const updatedClient: ClientSummary = {
      id: updatedUser.id,
      full_name: updatedUser.full_name,
      phone: updatedUser.phone,
      role: "client",
    };
    setClients((current) => {
      if (updatedUser.role !== "client") {
        return current.filter((client) => client.id !== updatedUser.id);
      }
      return current.some((client) => client.id === updatedUser.id)
        ? current.map((client) => (client.id === updatedUser.id ? updatedClient : client))
        : [...current, updatedClient];
    });
    setAssignments((current) =>
      updatedUser.assignment_ended
        ? current.filter((assignment) => assignment.agent_id !== updatedUser.id)
        : current.map((assignment) =>
            assignment.agent_id === updatedUser.id
              ? {
                  ...assignment,
                  agent_name: updatedUser.full_name,
                  agent_phone: updatedUser.phone,
                }
              : assignment,
          ),
    );
    if (updatedUser.id === user.id) onUserUpdated(updatedUser);
    return updatedUser;
  }

  async function createAccount(
    event: FormEvent<HTMLFormElement>,
    fixedRole?: "admin" | "agent" | "client",
  ) {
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
      ...(fixedRole !== "client" && (fixedRole ?? teamRole) === "agent"
        ? {
            address: String(formData.get("address") ?? "").trim(),
            country_code: formData.get("country_code") === "TD" ? "TD" : "SN",
            city: String(formData.get("city") ?? "").trim(),
          }
        : {}),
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
      if (!response.ok)
        throw new Error(responseMessage(payload, "Création du compte impossible."));
      setNotice(
        "Le compte a été créé. Communiquez ses identifiants à la personne de manière sécurisée.",
      );
      form.reset();
      if (!fixedRole) {
        setTeamRole("agent");
        setTeamAgentLocationFormVersion((version) => version + 1);
      }
      setReloadVersion((version) => version + 1);
    } catch (createError: unknown) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Création du compte impossible.",
      );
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
      setError(
        createError instanceof Error ? createError.message : "Création du point impossible.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function updatePointName(
    event: FormEvent<HTMLFormElement>,
    point: AdminPointSummary,
  ) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    try {
      const response = await apiFetch(
        `/api/admin/points/${encodeURIComponent(point.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({ name }),
        },
      );
      await ensureSuccess(response, "Modification du nom du point impossible.");
      setEditingPointNameId(null);
      setNotice("Le nom du point de vente a été modifié.");
      setReloadVersion((version) => version + 1);
    } catch (updateError: unknown) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Modification du nom du point impossible.",
      );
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
      setAssignmentAgentId("");
      setAssignmentPointId("");
      setEditingAssignmentAgentId(null);
      setNotice("L’agent a été affecté au point de vente.");
      setReloadVersion((version) => version + 1);
    } catch (assignError: unknown) {
      setError(
        assignError instanceof Error
          ? assignError.message
          : "Affectation de l’agent impossible.",
      );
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
        body: JSON.stringify({
          point_id: assignment.point_id,
          agent_id: assignment.agent_id,
        }),
      });
      await ensureSuccess(response, "Retrait de l’affectation impossible.");
      setEditingAssignmentAgentId((editingAgentId) =>
        editingAgentId === assignment.agent_id ? null : editingAgentId,
      );
      setNotice("L’affectation a été terminée.");
      setReloadVersion((version) => version + 1);
    } catch (endError: unknown) {
      setError(
        endError instanceof Error
          ? endError.message
          : "Retrait de l’affectation impossible.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function reassignAgent(
    event: FormEvent<HTMLFormElement>,
    assignment: AgentAssignment,
  ) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setPayoutError("");
    setNotice("");
    const values = new FormData(event.currentTarget);
    try {
      const response = await apiFetch("/api/admin/point-agents/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          current_point_id: assignment.point_id,
          point_id: String(values.get("point_id") ?? ""),
          agent_id: assignment.agent_id,
          reason: String(values.get("reason") ?? ""),
        }),
      });
      await ensureSuccess(response, "Réaffectation de l’agent impossible.");
      setEditingAssignmentAgentId(null);
      setNotice("Le point de l’agent a été modifié.");
      setReloadVersion((version) => version + 1);
    } catch (reassignError: unknown) {
      setError(
        reassignError instanceof Error
          ? reassignError.message
          : "Réaffectation de l’agent impossible.",
      );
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
      setNotice(
        `Tarif ${countryName(sourceCountry)} → ${countryName(destinationCountry)} enregistré.`,
      );
      setReloadVersion((version) => version + 1);
    } catch (saveError: unknown) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Enregistrement du tarif impossible.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function sendDepositRequest(
    request: PendingDepositRequest,
    form?: HTMLFormElement | null,
  ) {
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
        throw new Error(
          responseMessage(payload, "Enregistrement du transfert impossible."),
        );
      }
      const created: TransferOperation = await response.json();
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
      const amountToCollect =
        principalCents + (created.sender_pays_fee ? feeCents : BigInt(0));
      setOperationConfirmation({
        operation: created,
        title: "Dépôt confirmé",
        message: `Montant à encaisser : ${formatCents(
          amountToCollect,
          created.source_currency,
        )}.`,
      });
      setDepositKey("");
      setPendingDeposit(null);
      setSelectedSourcePointId("");
      setSelectedDestinationPointId("");
      setAmountInput("");
      setSenderPaysFee(false);
      form?.reset();
      setReloadVersion((version) => version + 1);
    } catch (depositError: unknown) {
      const message =
        depositError instanceof Error
          ? depositError.message
          : "Enregistrement du transfert impossible.";
      if (retryable) {
        setPendingDeposit(request);
        setDepositKey(request.key);
        setError(
          `${message} Le transfert peut déjà être enregistré : utilisez « Réessayer sans doublon ».`,
        );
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
        sender_phone: senderPhone
          ? internationalPhoneNumber(senderPhone, senderPhoneCountry)
          : null,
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
    qrReference: string | null,
    recipientSignatureDataUrl: string | null,
  ) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch(
        `/api/agent/operations/${encodeURIComponent(operationId)}/payout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({
            identity_and_payout_confirmed: true,
            payout_method: payoutMethod,
            payout_reference: payoutMethod === "wave" ? payoutReference : null,
            qr_reference: payoutMethod === "cash" ? qrReference : null,
            recipient_signature_data_url:
              payoutMethod === "cash" ? recipientSignatureDataUrl : null,
          }),
        },
      );
      await ensureSuccess(response, "Confirmation du paiement impossible.");
      const completedOperation: TransferOperation = await response.json();
      setOperationConfirmation({
        operation: completedOperation,
        title: "Retrait confirmé",
        message:
          payoutMethod === "wave"
            ? "Le paiement Wave a été enregistré avec sa référence."
            : "Le retrait en espèces a été confirmé.",
      });
      if (scannedOperation?.id === operationId) {
        setScannedPayoutDialogOpen(false);
        setScannedOperation(null);
        setScannedPayoutReference(null);
      }
      setReloadVersion((version) => version + 1);
    } catch (payoutError: unknown) {
      const message =
        payoutError instanceof Error
          ? payoutError.message
          : "Confirmation du paiement impossible.";
      setPayoutError(message);
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function lookupPayoutByQr(reference: string) {
    setQrLookupLoading(true);
    setError("");
    setPayoutError("");
    setQrLookupError("");
    setScannedPayoutDialogOpen(false);
    setScannedOperation(null);
    setScannedPayoutReference(null);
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
      await ensureSuccess(
        response,
        "Reçu introuvable pour un point auquel vous êtes affecté.",
      );
      const operation: TransferOperation = await response.json();
      setScannedOperation(operation);
      setScannedPayoutReference(reference);
      setScannedPayoutDialogOpen(true);
    } catch (lookupError: unknown) {
      setQrLookupError(
        lookupError instanceof Error
          ? lookupError.message
          : "La recherche du reçu a échoué.",
      );
    } finally {
      setQrLookupLoading(false);
    }
  }

  const additionalPageTitles: Partial<Record<WorkspacePage, string>> = {
    "agent-operations": "Toutes les opérations",
    "agent-paid": "Paiements confirmés",
    "agent-points": "Points affectés",
  };
  const pageTitle =
    navigation.find((item) => item.id === page)?.label ??
    additionalPageTitles[page] ??
    "Mon espace";
  const activePoints = points.filter((point) => point.active);
  const assignedAgentIds = new Set(assignments.map((assignment) => assignment.agent_id));
  const activeAgents = agents.filter(
    (agent) => agent.role === "agent" && !assignedAgentIds.has(agent.id),
  );
  const selectedAssignmentAgent = agents.find(
    (agent) => agent.id === assignmentAgentId,
  );
  const assignmentPoints = selectedAssignmentAgent?.country_code
    ? activePoints.filter(
        (point) => point.country_code === selectedAssignmentAgent.country_code,
      )
    : [];
  const reassignmentPointsByAgent = new Map<string, AdminPointSummary[]>();
  for (const assignment of assignments) {
    const agentCountry = agents.find((agent) => agent.id === assignment.agent_id)?.country_code;
    reassignmentPointsByAgent.set(
      assignment.agent_id,
      activePoints.filter(
        (point) =>
          point.id !== assignment.point_id &&
          agentCountry !== undefined &&
          point.country_code === agentCountry,
      ),
    );
  }
  const filteredClients = clients.filter((client) => {
    const query = clientSearch.trim().toLocaleLowerCase("fr");
    return (
      !query ||
      client.full_name.toLocaleLowerCase("fr").includes(query) ||
      client.phone.includes(query)
    );
  });
  const assignedPointIds = new Set(
    agentPoints?.assigned_points.map((point) => point.id) ?? [],
  );
  const otherPendingPayouts = operations.filter(
    (operation) =>
      operation.status === "awaiting_payout" &&
      assignedPointIds.has(operation.destination_point.id) &&
      operation.id !== scannedOperation?.id,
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
  const selectedSourcePoint = agentPoints?.assigned_points.find(
    (point) => point.id === selectedSourcePointId,
  );
  const selectedDestinationPoint = agentPoints?.available_destinations.find(
    (point) => point.id === selectedDestinationPointId,
  );
  const selectedFeeRule = feeRules.find(
    (rule) =>
      rule.source_country === selectedSourcePoint?.country_code &&
      rule.destination_country === selectedDestinationPoint?.country_code,
  );
  const transferPreview = calculatePreview(amountInput, selectedFeeRule, senderPaysFee);
  const eligibleDestinations =
    agentPoints?.available_destinations.filter(
      (point) =>
        !selectedSourcePoint || point.country_code !== selectedSourcePoint.country_code,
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
    .filter(
      (operation) =>
        operation.status === "awaiting_payout" && operation.direction !== "sent",
    )
    .reduce<Record<CurrencyCode, bigint>>(
      (totals, operation) => {
        const cents = parseScaledDecimal(operation.amount_to_receive, 2);
        if (cents === null) throw new Error("Montant reçu invalide.");
        totals[operation.destination_currency] += cents;
        return totals;
      },
      { XOF: BigInt(0), XAF: BigInt(0) },
    );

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
          onOpenProfile={() => setProfileDialogOpen(true)}
          onSignOut={() => void signOut()}
          operations={operations}
          page={page}
          pendingByCurrency={pendingByCurrency}
          locale={initialLocale}
          user={user}
          onToggleTheme={onToggleTheme}
          theme={theme}
        />
        <AccountProfileDialog
          isOpen={profileDialogOpen}
          onChangePassword={changeOwnPassword}
          onClose={() => setProfileDialogOpen(false)}
          onSaveProfile={saveOwnProfile}
          user={user}
        />
      </>
    );
  }

  return (
    <main className={`${styles.workspace} ${user.role === "agent" ? styles.agentWorkspace : ""}`}>
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      <OperationSuccessDialog
        confirmation={operationConfirmation}
        onClose={() => setOperationConfirmation(null)}
        onViewOperation={(operation) => {
          setOperationConfirmation(null);
          openRecentAgentOperation(operation);
        }}
      />
      <AccountProfileDialog
        isOpen={profileDialogOpen}
        onChangePassword={changeOwnPassword}
        onClose={() => setProfileDialogOpen(false)}
        onSaveProfile={saveOwnProfile}
        user={user}
      />
      {!online ? (
        <div className={styles.offlineBanner} role="status">
          Connexion interrompue. Vérifiez votre réseau avant de réessayer une opération.
        </div>
      ) : null}

      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <Building2 size={21} aria-hidden="true" />
          <strong>T TRANSFERT</strong>
        </div>
        <p className={styles.sectionLabel}>ESPACE {user.role.toUpperCase()}</p>
        <nav aria-label="Navigation de l’espace">
          {navigation.map((item) => (
            <button
              aria-current={page === item.id ? "page" : undefined}
              className={page === item.id ? styles.navActive : ""}
              key={item.id}
              onClick={() => {
                setFocusedAgentOperationId(null);
                setPage(item.id);
                setNotice("");
                setError("");
                if (item.id === "admin-operations") {
                  void loadAdminOperations(
                    0,
                    adminOperationSearch,
                    adminOperationStatus,
                  );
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
              <Clock3 size={15} aria-hidden="true" />
              <span>Opérations récentes</span>
              <span className={styles.sidebarRecentCount}>{operations.length}</span>
              <ChevronRight
                className={recentOperationsOpen ? styles.sidebarRecentExpanded : ""}
                size={15}
                aria-hidden="true"
              />
            </button>
            {recentOperationsOpen ? (
              <div
                aria-label="Les huit opérations les plus récentes"
                className={styles.sidebarRecentList}
                id="agent-recent-operations"
              >
                {recentOperations.length ? (
                  recentOperations.map((operation) => (
                    <button
                      aria-label={`Ouvrir l’opération ${operation.receipt_number}`}
                      className={styles.sidebarRecentItem}
                      key={operation.id}
                      onClick={() => openRecentAgentOperation(operation)}
                      type="button"
                    >
                      <div className={styles.sidebarRecentItemHeading}>
                        <strong>{operation.receipt_number}</strong>
                        <span
                          className={
                            operation.status === "awaiting_payout"
                              ? styles.sidebarRecentPending
                              : operation.status === "paid"
                                ? styles.sidebarRecentPaid
                                : styles.sidebarRecentCancelled
                          }
                        >
                          {operation.status === "awaiting_payout"
                            ? "À retirer"
                            : operation.status === "paid"
                              ? "Payé"
                              : "Annulé"}
                        </span>
                      </div>
                      <span
                        className={styles.sidebarRecentPeople}
                        title={`${operation.sender_name} → ${operation.recipient_name}`}
                      >
                        {operation.sender_name} → {operation.recipient_name}
                      </span>
                      <small>
                        {operation.source_point.city} →{" "}
                        {operation.destination_point.city}
                      </small>
                    </button>
                  ))
                ) : (
                  <p className={styles.sidebarRecentEmpty}>
                    {loading ? "Chargement des opérations…" : "Aucune opération enregistrée."}
                  </p>
                )}
              </div>
            ) : null}
          </section>
        ) : null}

        <div className={styles.userCard}>
          <span className={styles.avatar}>
            <UserRound size={17} aria-hidden="true" />
          </span>
          <span>
            <strong>{user.full_name}</strong>
            <small>{user.phone}</small>
          </span>
        </div>
        <button
          aria-label="Se déconnecter"
          className={styles.signOutButton}
          onClick={() => void signOut()}
          type="button"
        >
          <LogOut size={16} aria-hidden="true" /> <span>Déconnexion</span>
        </button>
      </aside>

      <section className={styles.main}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>VOTRE ESPACE</p>
            <h1>{pageTitle}</h1>
          </div>
          <div className={styles.headerActions}>
            <button
              aria-label="Ouvrir mon profil"
              className={styles.secondaryButton}
              onClick={() => setProfileDialogOpen(true)}
              type="button"
            >
              <UserRound aria-hidden="true" size={16} />
              Mon profil
            </button>
            <span className={styles.roleBadge}>{user.role}</span>
            <ThemeToggle locale={initialLocale} onToggle={onToggleTheme} theme={theme} />
            <button
              aria-label="Actualiser les données"
              className={styles.refreshButton}
              disabled={loading}
              onClick={() => {
                setError("");
                setLoading(true);
                setReloadVersion((version) => version + 1);
                if (page === "admin-operations" && isAdmin) {
                  void loadAdminOperations(
                    0,
                    adminOperationSearch,
                    adminOperationStatus,
                  );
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
              <RefreshCw size={16} aria-hidden="true" />
              <span>Actualiser</span>
            </button>
          </div>
        </header>

        {loading ? (
          <p className={styles.loading}>Chargement des données sécurisées…</p>
        ) : null}

        {page === "dashboard" && isAdmin ? (
          <AdminDashboard
            loading={loading}
            onNavigate={(nextPage) => {
              setPage(nextPage);
              if (nextPage === "admin-operations") {
                void loadAdminOperations(
                  0,
                  adminOperationSearch,
                  adminOperationStatus,
                );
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
                <p>
                  Créez un accès pour un agent ou un autre administrateur. Les clients se
                  gèrent dans l’onglet dédié.
                </p>
              </div>
              <details className={styles.staffFormDisclosure}>
                <summary>
                  <span><Plus size={16} aria-hidden="true" /> Nouveau compte d’équipe</span>
                  <ChevronRight size={17} aria-hidden="true" />
                </summary>
                <div className={styles.staffFormDisclosureBody}>
                  <form className={styles.form} onSubmit={(event) => void createAccount(event)}>
                    <label>
                      Nom complet
                      <input
                        autoComplete="name"
                        maxLength={200}
                        minLength={2}
                        name="full_name"
                        required
                      />
                    </label>
                    <label>
                      Téléphone
                      <span className={styles.phoneEntry}>
                        <span className={styles.phoneCountryPicker}>
                          <span
                            aria-hidden="true"
                            className={`${styles.phoneFlag} ${
                              teamPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag
                            }`}
                          />
                          <select
                            aria-label="Pays et indicatif du compte équipe"
                            onChange={(event) =>
                              setTeamPhoneCountry(event.target.value === "TD" ? "TD" : "SN")
                            }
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
                      <small className={styles.phoneHint}>
                        L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un
                        numéro international.
                      </small>
                    </label>
                    <label>
                      Rôle
                      <select
                        name="role"
                        onChange={(event) =>
                          setTeamRole(event.target.value === "admin" ? "admin" : "agent")
                        }
                        value={teamRole}
                      >
                        <option value="agent">Agent</option>
                        <option value="admin">Administrateur</option>
                      </select>
                    </label>
                    {teamRole === "agent" ? (
                      <AgentLocationFields key={teamAgentLocationFormVersion} />
                    ) : null}
                    <label>
                      Mot de passe temporaire (12 caractères minimum)
                      <input
                        autoComplete="new-password"
                        maxLength={128}
                        minLength={12}
                        name="password"
                        required
                        type="password"
                      />
                    </label>
                    <button className={styles.primaryButton} disabled={submitting} type="submit">
                      {submitting ? "Création…" : "Créer le compte équipe"}{" "}
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </details>
            </section>

            <AdminAccountManagementPanel
              currentUserId={user.id}
              loading={loading}
              onUpdate={updateManagedAccount}
              users={adminUsers}
            />

            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>À configurer</h2>
                <p>Suivez ces étapes pour que l’équipe puisse traiter les transferts.</p>
              </div>
              <ol className={styles.setupChecklist}>
                <li className={points.length ? styles.setupComplete : ""}>
                  <span>{points.length ? "✓" : "1"}</span>
                  <div>
                    <strong>Créer les points de vente</strong>
                    <small>{points.length} point(s) configuré(s)</small>
                  </div>
                </li>
                <li className={assignments.length ? styles.setupComplete : ""}>
                  <span>{assignments.length ? "✓" : "2"}</span>
                  <div>
                    <strong>Affecter les agents</strong>
                    <small>{assignments.length} affectation(s) active(s)</small>
                  </div>
                </li>
                <li
                  className={
                    feeRules.filter((rule) => rule.active && rule.exchange_rate).length >= 2
                      ? styles.setupComplete
                      : ""
                  }
                >
                  <span>
                    {feeRules.filter((rule) => rule.active && rule.exchange_rate).length >= 2
                      ? "✓"
                      : "3"}
                  </span>
                  <div>
                    <strong>Configurer les frais et taux</strong>
                    <small>
                      {feeRules.filter((rule) => rule.active && rule.exchange_rate).length}/2
                      trajets prêts
                    </small>
                  </div>
                </li>
              </ol>
              <button
                className={styles.secondaryButton}
                onClick={() => setPage("points")}
                type="button"
              >
                Configurer les points <ArrowRight size={15} aria-hidden="true" />
              </button>
            </section>
          </div>
        ) : null}

        {page === "clients" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Ajouter un client</h2>
                <p>
                  Création manuelle sans OTP SMS. Le numéro ne sera pas vérifié tant que la
                  vérification SMS n’est pas intégrée.
                </p>
              </div>
              <details className={styles.staffFormDisclosure}>
                <summary>
                  <span><Plus size={16} aria-hidden="true" /> Nouveau client</span>
                  <ChevronRight size={17} aria-hidden="true" />
                </summary>
                <div className={styles.staffFormDisclosureBody}>
                  <form
                    className={styles.form}
                    onSubmit={(event) => void createAccount(event, "client")}
                  >
                    <label>
                      Nom complet
                      <input
                        autoComplete="name"
                        maxLength={200}
                        minLength={2}
                        name="full_name"
                        required
                      />
                    </label>
                    <label>
                      Téléphone
                      <span className={styles.phoneEntry}>
                        <span className={styles.phoneCountryPicker}>
                          <span
                            aria-hidden="true"
                            className={`${styles.phoneFlag} ${
                              clientPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag
                            }`}
                          />
                          <select
                            aria-label="Pays et indicatif du client"
                            onChange={(event) =>
                              setClientPhoneCountry(event.target.value === "TD" ? "TD" : "SN")
                            }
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
                      <small className={styles.phoneHint}>
                        L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un
                        numéro international.
                      </small>
                    </label>
                    <label>
                      Mot de passe initial (12 caractères minimum)
                      <input
                        autoComplete="new-password"
                        maxLength={128}
                        minLength={12}
                        name="password"
                        required
                        type="password"
                      />
                    </label>
                    <button className={styles.primaryButton} disabled={submitting} type="submit">
                      {submitting ? "Création…" : "Créer le client"}{" "}
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </details>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Clients enregistrés</h2>
                <p>
                  {filteredClients.length} sur {clients.length} client(s) · coordonnées
                  visibles uniquement par l’administration
                </p>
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
                    <div>
                      <strong>{client.full_name}</strong>
                      <span>{client.phone}</span>
                    </div>
                    <span className={styles.statusBadge}>Client</span>
                  </article>
                ))}
                {!clients.length ? (
                  <p className={styles.muted}>
                    Aucun client enregistré. Utilisez le formulaire pour en ajouter un.
                  </p>
                ) : null}
                {clients.length > 0 && !filteredClients.length ? (
                  <p className={styles.muted}>
                    Aucun client ne correspond à cette recherche.
                  </p>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}

        {page === "points" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Ajouter un point de vente</h2>
                <p>
                  Les points doivent correspondre à un lieu de départ ou de retrait réel.
                </p>
              </div>
              <details className={styles.staffFormDisclosure}>
                <summary>
                  <span><Plus size={16} aria-hidden="true" /> Nouveau point de vente</span>
                  <ChevronRight size={17} aria-hidden="true" />
                </summary>
                <div className={styles.staffFormDisclosureBody}>
                  <form className={styles.form} onSubmit={(event) => void createPoint(event)}>
                    <label>
                      Nom du point
                      <input
                        autoComplete="organization"
                        maxLength={150}
                        minLength={2}
                        name="name"
                        required
                      />
                    </label>
                    <label>
                      Ville
                      <input maxLength={100} minLength={2} name="city" required />
                    </label>
                    <label>
                      Pays
                      <select defaultValue="SN" name="country_code">
                        <option value="SN">Sénégal (XOF)</option>
                        <option value="TD">Tchad (XAF)</option>
                      </select>
                    </label>
                    <button className={styles.primaryButton} disabled={submitting} type="submit">
                      <Plus size={16} aria-hidden="true" /> Ajouter le point
                    </button>
                  </form>
                </div>
              </details>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Points enregistrés</h2>
                <p>{points.length} point(s)</p>
              </div>
              <div className={styles.list}>
                {points.map((point) => {
                  const cashSession = point.active_cash_session;
                  return (
                    <details className={styles.adminPointEntry} key={point.id}>
                      <summary className={styles.adminPointSummary}>
                        <span className={styles.adminPointIdentity}>
                          <strong>{point.name}</strong>
                          <span>
                            {point.city} · {countryName(point.country_code)}
                          </span>
                        </span>
                        <span className={styles.adminPointSummaryMeta}>
                          <span
                            className={point.active ? styles.statusActive : styles.statusInactive}
                          >
                            {point.active ? "Actif" : "Inactif"}
                          </span>
                          <small>{cashSession ? "Caisse ouverte" : "Aucune session"}</small>
                        </span>
                        <ChevronRight className={styles.adminPointChevron} size={18} aria-hidden="true" />
                      </summary>
                      <div className={styles.adminPointDetails}>
                        {editingPointNameId === point.id ? (
                          <form
                            className={styles.assignmentEditForm}
                            onSubmit={(event) => void updatePointName(event, point)}
                          >
                            <label>
                              Nom du point
                              <input
                                autoComplete="organization"
                                defaultValue={point.name}
                                maxLength={150}
                                minLength={2}
                                name="name"
                                required
                              />
                            </label>
                            <div className={styles.assignmentEditActions}>
                              <button
                                className={styles.primaryButton}
                                disabled={submitting}
                                type="submit"
                              >
                                Enregistrer
                              </button>
                              <button
                                className={styles.secondaryButton}
                                disabled={submitting}
                                onClick={() => setEditingPointNameId(null)}
                                type="button"
                              >
                                Annuler
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            className={styles.secondaryButton}
                            onClick={() => setEditingPointNameId(point.id)}
                            type="button"
                          >
                            Modifier le nom du point
                          </button>
                        )}
                        {cashSession ? (
                          <section className={styles.adminPointSession}>
                            <div className={styles.adminPointSessionHeading}>
                              <div>
                                <strong>Session de caisse ouverte</strong>
                                <span>
                                  {cashSession.opened_by.full_name} ·{" "}
                                  {cashSession.opened_by.phone}
                                </span>
                              </div>
                              <span className={styles.statusActive}>En cours</span>
                            </div>
                            <div className={styles.adminPointSessionMeta}>
                              <div>
                                <span>Ouverte le</span>
                                <strong>
                                  {new Date(cashSession.opened_at).toLocaleString("fr-FR")}
                                </strong>
                              </div>
                              <div>
                                <span>Fonds compté à l’ouverture</span>
                                <strong>
                                  {formatAmount(
                                    cashSession.opening_balance,
                                    cashSession.currency,
                                  )}
                                </strong>
                              </div>
                              <div>
                                <span>Dépôts espèces</span>
                                <strong>
                                  {formatAmount(
                                    cashSession.cash_deposits,
                                    cashSession.currency,
                                  )}
                                </strong>
                              </div>
                              <div>
                                <span>Paiements et remboursements</span>
                                <strong>
                                  {formatAmount(
                                    cashSession.cash_payouts,
                                    cashSession.currency,
                                  )}
                                </strong>
                              </div>
                              {cashSession.opening_expected_balance !== null ? (
                                <>
                                  <div>
                                    <span>Clôture précédente</span>
                                    <strong>
                                      {formatAmount(
                                        cashSession.opening_expected_balance,
                                        cashSession.currency,
                                      )}
                                    </strong>
                                  </div>
                                  <div>
                                    <span>Écart à la relève</span>
                                    <strong>
                                      {formatAmount(
                                        cashSession.opening_variance,
                                        cashSession.currency,
                                      )}
                                    </strong>
                                  </div>
                                </>
                              ) : null}
                            </div>
                          </section>
                        ) : (
                          <p className={styles.adminPointNoSession}>
                            Aucune session de caisse ouverte
                          </p>
                        )}
                      </div>
                    </details>
                  );
                })}
                {!points.length ? (
                  <p className={styles.muted}>
                    Aucun point de vente n’est configuré.
                  </p>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}

        {page === "agents" && isAdmin ? (
          <div className={styles.contentGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Affecter un agent</h2>
                <p>Chaque agent ne peut être affecté qu’à un seul point de vente.</p>
              </div>
              <details className={styles.staffFormDisclosure}>
                <summary>
                  <span><Plus size={16} aria-hidden="true" /> Nouvelle affectation</span>
                  <ChevronRight size={17} aria-hidden="true" />
                </summary>
                <div className={styles.staffFormDisclosureBody}>
                  <form className={styles.form} onSubmit={(event) => void assignAgent(event)}>
                    <label>
                      Agent
                      <select
                        name="agent_id"
                        onChange={(event) => {
                          setAssignmentAgentId(event.target.value);
                          setAssignmentPointId("");
                        }}
                        required
                        value={assignmentAgentId}
                      >
                        <option disabled value="">
                          Choisir un agent
                        </option>
                        {activeAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.full_name} · {agent.city ?? "Ville non renseignée"} (
                            {agent.country_code ?? "Pays manquant"})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Point de vente
                      <select
                        name="point_id"
                        onChange={(event) => setAssignmentPointId(event.target.value)}
                        required
                        value={assignmentPointId}
                      >
                        <option disabled value="">
                          {selectedAssignmentAgent?.country_code
                            ? assignmentPoints.length
                              ? "Choisir un point du même pays"
                              : `Aucun point actif en ${countryName(selectedAssignmentAgent.country_code)}`
                            : "Choisissez d’abord un agent avec son pays renseigné"}
                        </option>
                        {assignmentPoints.map((point) => (
                          <option key={point.id} value={point.id}>
                            {point.name} · {point.city} ({point.country_code})
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className={styles.primaryButton}
                      disabled={submitting || !activeAgents.length || !assignmentPoints.length}
                      type="submit"
                    >
                      Affecter l’agent <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </details>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h2>Affectations actives</h2>
                <p>
                  Modifiez le point ou terminez l’affectation. Pour changer de pays, clôturez
                  d’abord la caisse, modifiez le pays de l’agent dans ses informations, puis
                  choisissez un point actif du nouveau pays.
                </p>
              </div>
              <div className={styles.list}>
                {assignments.map((assignment) => {
                  const eligiblePoints =
                    reassignmentPointsByAgent.get(assignment.agent_id) ?? [];
                  const assignedAgent = agents.find(
                    (agent) => agent.id === assignment.agent_id,
                  );
                  return (
                  <article
                    className={`${styles.listRow} ${
                      editingAssignmentAgentId === assignment.agent_id
                        ? styles.assignmentEditingRow
                        : ""
                    }`}
                    key={`${assignment.point_id}-${assignment.agent_id}`}
                  >
                    <div>
                      <strong>{assignment.agent_name}</strong>
                      <span>
                        {assignment.agent_phone} · {assignment.point.name},{" "}
                        {assignment.point.city}
                      </span>
                      {editingAssignmentAgentId === assignment.agent_id ? (
                        <form
                          className={styles.assignmentEditForm}
                          onSubmit={(event) => void reassignAgent(event, assignment)}
                        >
                          <label>
                            Nouveau point
                            <select defaultValue="" name="point_id" required>
                              <option disabled value="">
                                {eligiblePoints.length
                                  ? "Choisir un point"
                                  : assignedAgent?.country_code
                                    ? `Aucun autre point actif en ${countryName(assignedAgent.country_code)}`
                                    : "Renseignez d’abord le pays de l’agent"}
                              </option>
                              {eligiblePoints.map((point) => (
                                  <option key={point.id} value={point.id}>
                                    {point.name} · {point.city}
                                  </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Motif
                            <input
                              maxLength={500}
                              minLength={3}
                              name="reason"
                              placeholder="Ex. réorganisation du point"
                              required
                            />
                          </label>
                          <div className={styles.assignmentEditActions}>
                            <button
                              className={styles.primaryButton}
                              disabled={submitting || !eligiblePoints.length}
                              type="submit"
                            >
                              Confirmer
                            </button>
                            <button
                              className={styles.secondaryButton}
                              disabled={submitting}
                              onClick={() => setEditingAssignmentAgentId(null)}
                              type="button"
                            >
                              Annuler
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </div>
                    <div className={styles.assignmentActions}>
                      {editingAssignmentAgentId === assignment.agent_id ? null : (
                        <button
                          aria-label={`Modifier le point de ${assignment.agent_name}`}
                          className={styles.iconButton}
                          disabled={submitting || !eligiblePoints.length}
                          onClick={() => setEditingAssignmentAgentId(assignment.agent_id)}
                          type="button"
                          title={
                            !eligiblePoints.length
                              ? assignedAgent?.country_code
                                ? `Aucun autre point actif en ${countryName(assignedAgent.country_code)}`
                                : "Renseignez d’abord le pays de l’agent"
                              : undefined
                          }
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        aria-label={`Terminer l’affectation de ${assignment.agent_name} à ${assignment.point.name}`}
                        className={styles.iconButton}
                        disabled={submitting}
                        onClick={() => void endAssignment(assignment)}
                        type="button"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                  );
                })}
                {!assignments.length ? (
                  <p className={styles.muted}>Aucune affectation active.</p>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}

        {page === "pricing" && isAdmin ? (
          <div className={styles.pricingGrid}>
            {(
              [
                { source: "SN", destination: "TD", defaultFee: "2.00" },
                { source: "TD", destination: "SN", defaultFee: "7.00" },
              ] as const
            ).map((corridor) => {
              const rule = feeRules.find(
                (item) =>
                  item.source_country === corridor.source &&
                  item.destination_country === corridor.destination,
              );
              return (
                <section className={styles.panel} key={`${corridor.source}-${corridor.destination}`}>
                  <div className={styles.panelHeading}>
                    <h2>
                      {countryName(corridor.source)} → {countryName(corridor.destination)}
                    </h2>
                    <p>
                      Les frais sont configurables. La parité XOF/XAF est fixe : 1 XOF = 1
                      XAF.
                    </p>
                  </div>
                  <form
                    className={styles.form}
                    onSubmit={(event) =>
                      void saveFeeRule(event, corridor.source, corridor.destination)
                    }
                  >
                    <label>
                      Frais (%)
                      <input
                        defaultValue={rule?.fee_percent ?? corridor.defaultFee}
                        max="99.99"
                        min="0"
                        name="fee_percent"
                        required
                        step="0.01"
                        type="number"
                      />
                    </label>
                    <label>
                      Taux de change fixe
                      <input
                        name="exchange_rate"
                        readOnly
                        required
                        step="0.00000001"
                        type="number"
                        value="1"
                      />
                    </label>
                    <label className={styles.checkboxLabel}>
                      <input defaultChecked={rule?.active ?? true} name="active" type="checkbox" />
                      Tarif actif
                    </label>
                    {rule ? (
                      <p className={styles.rateSummary}>
                        Actuellement : {rule.fee_percent}% · taux{" "}
                        {rule.exchange_rate ?? "non renseigné"} ·{" "}
                        {rule.active ? "actif" : "inactif"}
                      </p>
                    ) : null}
                    <button
                      className={styles.primaryButton}
                      disabled={submitting}
                      type="submit"
                    >
                      Enregistrer le tarif <ArrowRight size={17} aria-hidden="true" />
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

        {(page === "agent-operations" || page === "agent-paid") &&
        user.role === "agent" ? (
          <AgentOperationsPanel
            focusedOperationId={focusedAgentOperationId}
            items={agentHistoryOperations}
            limit={OPERATIONS_PAGE_SIZE}
            loading={agentHistoryLoading}
            offset={agentHistoryOffset}
            onApplyFilters={(search, statusFilter) => {
              setFocusedAgentOperationId(null);
              setAgentHistorySearch(search);
              if (page === "agent-operations") setAgentHistoryStatus(statusFilter);
              void loadAgentHistory(
                0,
                search,
                page === "agent-paid" ? "paid" : statusFilter,
              );
            }}
            onConfirmRefund={(operation) =>
              void confirmAgentRefund(
                operation.id,
                operation.refund_amount ?? operation.amount_sent,
              )
            }
            onPageChange={(offset) => {
              setFocusedAgentOperationId(null);
              void loadAgentHistory(
                offset,
                agentHistorySearch,
                page === "agent-paid" ? "paid" : agentHistoryStatus,
              );
            }}
            onSearchChange={(search) => {
              setFocusedAgentOperationId(null);
              setAgentHistorySearch(search);
            }}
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
              <p>
                Saisissez le montant du transfert et indiquez si l’expéditeur règle les
                frais ou s’ils seront déduits à destination.
              </p>
            </div>

            <form
              className={styles.form}
              onSubmit={(event) => void recordDeposit(event)}
              ref={depositFormRef}
            >
              <fieldset
                className={styles.depositFormFieldset}
                disabled={Boolean(pendingDeposit)}
              >
                <label>
                  Point de départ
                  <select
                    value={selectedSourcePointId}
                    name="source_point_id"
                    onChange={(event) => {
                      const sourcePointId = event.target.value;
                      const sourcePoint = agentPoints?.assigned_points.find(
                        (point) => point.id === sourcePointId,
                      );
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
                    {agentPoints?.assigned_points.map((point) => (
                      <option key={point.id} value={point.id}>
                        {point.name} · {point.city} ({point.country_code})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Point de retrait
                  <select
                    disabled={!selectedSourcePoint}
                    name="destination_point_id"
                    onChange={(event) => {
                      const destinationPointId = event.target.value;
                      const destinationPoint = eligibleDestinations.find(
                        (point) => point.id === destinationPointId,
                      );
                      setSelectedDestinationPointId(destinationPointId);
                      if (destinationPoint)
                        setRecipientPhoneCountry(destinationPoint.country_code);
                      setDepositKey("");
                    }}
                    required
                    value={selectedDestinationPointId}
                  >
                    <option value="">Choisir le point de retrait</option>
                    {eligibleDestinations.map((point) => (
                      <option key={point.id} value={point.id}>
                        {point.name} · {point.city} ({point.country_code})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Nom de l’expéditeur
                  <input
                    autoComplete="name"
                    maxLength={200}
                    minLength={2}
                    name="sender_name"
                    onChange={() => setDepositKey("")}
                    required
                  />
                </label>
                <label>
                  Téléphone de l’expéditeur (facultatif)
                  <span className={styles.phoneEntry}>
                    <span className={styles.phoneCountryPicker}>
                      <span
                        aria-hidden="true"
                        className={`${styles.phoneFlag} ${
                          senderPhoneCountry === "TD" ? styles.chadFlag : styles.senegalFlag
                        }`}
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
                  <small className={styles.phoneHint}>
                    L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un
                    numéro international.
                  </small>
                </label>
                <label>
                  Nom du bénéficiaire
                  <input
                    maxLength={200}
                    minLength={2}
                    name="recipient_name"
                    onChange={() => setDepositKey("")}
                    required
                  />
                </label>
                <label>
                  Téléphone du bénéficiaire
                  <span className={styles.phoneEntry}>
                    <span className={styles.phoneCountryPicker}>
                      <span
                        aria-hidden="true"
                        className={`${styles.phoneFlag} ${
                          recipientPhoneCountry === "TD"
                            ? styles.chadFlag
                            : styles.senegalFlag
                        }`}
                      />
                      <select
                        aria-label="Pays et indicatif du bénéficiaire"
                        onChange={(event) => {
                          setRecipientPhoneCountry(
                            event.target.value === "TD" ? "TD" : "SN",
                          );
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
                  <small className={styles.phoneHint}>
                    L’indicatif est ajouté automatiquement. Vous pouvez aussi coller un
                    numéro international.
                  </small>
                </label>
                <label>
                  Montant du transfert (hors frais)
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
                {transferPreview &&
                selectedFeeRule?.exchange_rate &&
                selectedSourcePoint &&
                selectedDestinationPoint ? (
                  <div className={styles.quotePanel} aria-live="polite">
                    <strong>Estimation avant enregistrement</strong>
                    <span>
                      Frais transfert ({selectedFeeRule.fee_percent} %) :{" "}
                      {formatCents(
                        transferPreview.feeCents,
                        currencyForCountry(selectedSourcePoint.country_code),
                      )}
                    </span>
                    <span>
                      À encaisser au dépôt :{" "}
                      {formatCents(
                        transferPreview.collectionCents,
                        currencyForCountry(selectedSourcePoint.country_code),
                      )}
                    </span>
                    <span>
                      Remis en espèces :{" "}
                      {formatCents(
                        transferPreview.cashReceiveCents,
                        currencyForCountry(selectedDestinationPoint.country_code),
                      )}
                    </span>
                    {transferPreview.waveReceiveCents !== null ? (
                      <>
                        <span>
                          Remis par Wave :{" "}
                          {formatCents(
                            transferPreview.waveReceiveCents,
                            currencyForCountry(selectedDestinationPoint.country_code),
                          )}{" "}
                          (supplément Wave 1 % déduit au retrait)
                        </span>
                      </>
                    ) : null}
                    <small>
                      Le bénéficiaire choisira espèces ou Wave au retrait. L’agent
                      effectuera lui-même l’envoi Wave hors de l’application et
                      enregistrera sa référence.
                    </small>
                  </div>
                ) : null}
                {depositBlockReason ? (
                  <p className={styles.alert} role="status">
                    {depositBlockReason}
                  </p>
                ) : null}
                <button
                  className={styles.primaryButton}
                  disabled={submitting || depositBlockReason !== null}
                  type="submit"
                >
                  {submitting ? "Enregistrement…" : "Enregistrer le transfert"}{" "}
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </fieldset>
            </form>

            {pendingDeposit ? (
              <div className={styles.depositRetryNotice} role="status">
                <span>
                  L’envoi n’a pas été confirmé. La reprise renverra exactement les mêmes
                  données avec la clé anti-doublon.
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
                  endpoint={`/api/agent/operations/${encodeURIComponent(
                    depositReceiptId,
                  )}/receipt`}
                  label="Télécharger le ticket de dépôt"
                />
                {depositWhatsAppUrl ? (
                  <a
                    className={styles.secondaryButton}
                    href={depositWhatsAppUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <MessageCircle size={17} aria-hidden="true" /> Préparer l’invitation
                    WhatsApp
                  </a>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}

        {page === "payouts" && user.role === "agent" ? (
          <section className={styles.panel}>
            <div className={styles.adminOperationsHeading}>
              <div className={styles.panelHeading}>
                <h2>Confirmer un retrait</h2>
                <p>
                  Vérifiez le reçu et l’identité avant de remettre les espèces ou d’effectuer
                  l’envoi Wave.
                </p>
              </div>
              <span className={styles.adminOperationsTotal}>
                {otherPendingPayouts.length} en attente
              </span>
            </div>
            <button
              className={`${styles.primaryButton} ${styles.payoutScanAction}`}
              disabled={qrLookupLoading}
              onClick={() => {
                setQrLookupError("");
                setQrScannerOpen(true);
              }}
              type="button"
            >
              <Camera size={17} aria-hidden="true" /> Scanner un reçu QR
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
            {qrLookupLoading ? (
              <p className={styles.loading}>Recherche du reçu…</p>
            ) : null}
            <div className={styles.operationList}>
              {scannedOperation && !scannedPayoutDialogOpen ? (
                <button
                  className={styles.scannedPayoutReopen}
                  onClick={() => setScannedPayoutDialogOpen(true)}
                  type="button"
                >
                  <span>
                    <strong>Reçu scanné · {scannedOperation.receipt_number}</strong>
                    <small>
                      {scannedOperation.recipient_name} ·{" "}
                      {formatAmount(
                        scannedOperation.amount_to_receive,
                        scannedOperation.destination_currency,
                      )}
                    </small>
                  </span>
                  <span className={styles.staffTransferAction}>
                    {scannedOperation.status === "awaiting_payout"
                      ? "Reprendre le retrait"
                      : "Voir le transfert"}
                    <ChevronRight aria-hidden="true" size={17} />
                  </span>
                </button>
              ) : null}
              {filteredPendingPayouts.map((operation) => (
                <details className={styles.staffTransferDisclosure} key={operation.id}>
                  <TransferCompactSummary
                    actionLabel="Vérifier et confirmer"
                    operation={operation}
                  />
                  <div className={styles.staffTransferDisclosureBody}>
                    <OperationDetails operation={operation} />
                    <ReceiptDownloadButton
                      endpoint={`/api/agent/operations/${encodeURIComponent(
                        operation.id,
                      )}/receipt`}
                      label="Générer le reçu de dépôt"
                    />
                    <PayoutConfirmationForm
                      operation={operation}
                      qrVerified={false}
                      qrReference={null}
                      submitting={submitting}
                      onConfirm={confirmPayout}
                    />
                  </div>
                </details>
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
        <>
          <dialog
            aria-labelledby="scanned-payout-title"
            className={styles.cashSessionDialog}
            onCancel={(event) => {
              event.preventDefault();
              setScannedPayoutDialogOpen(false);
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setScannedPayoutDialogOpen(false);
              }
            }}
            onClose={() => setScannedPayoutDialogOpen(false)}
            ref={scannedPayoutDialogRef}
          >
            {scannedOperation ? (
              <div className={styles.cashSessionDialogContent}>
                <header className={styles.cashSessionDialogHeader}>
                  <div>
                    <p>Reçu QR · {scannedOperation.receipt_number}</p>
                    <h2 id="scanned-payout-title">
                      {scannedOperation.status === "awaiting_payout"
                        ? "Confirmer le retrait"
                        : "Détails du transfert"}
                    </h2>
                    <span>
                      {scannedOperation.status === "awaiting_payout"
                        ? "Vérifiez l’identité du bénéficiaire avant toute remise de fonds."
                        : "Le statut du transfert ne permet plus de confirmer un retrait."}
                    </span>
                  </div>
                  <button
                    aria-label="Fermer le retrait scanné"
                    className={styles.cashSessionDialogClose}
                    onClick={() => setScannedPayoutDialogOpen(false)}
                    type="button"
                  >
                    <X aria-hidden="true" size={18} />
                  </button>
                </header>

                <OperationDetails operation={scannedOperation} />
                <ReceiptDownloadButton
                  endpoint={`/api/agent/operations/${encodeURIComponent(
                    scannedOperation.id,
                  )}/receipt`}
                  label="Générer le reçu"
                />
                {scannedOperation.status === "awaiting_payout" ? (
                  <>
                    <p className={styles.muted}>
                      Ce reçu correspond à un seul transfert. Les autres reçus se règlent
                      séparément, un QR à la fois.
                    </p>
                    {payoutError ? (
                      <p className={styles.alert} role="alert">
                        {payoutError}
                      </p>
                    ) : null}
                    <PayoutConfirmationForm
                      operation={scannedOperation}
                      qrVerified={scannedOperation.qr_verified ?? false}
                      qrReference={scannedPayoutReference}
                      submitting={submitting}
                      onConfirm={confirmPayout}
                    />
                  </>
                ) : (
                  <p className={styles.muted}>
                    {scannedOperation.status === "paid"
                      ? "Ce transfert a déjà été payé; aucun nouveau paiement ne peut être confirmé."
                      : "Ce transfert est annulé; aucun paiement ne peut être confirmé."}
                  </p>
                )}
              </div>
            ) : null}
          </dialog>
          <AgentQrScanner
            isOpen={qrScannerOpen}
            onClose={() => setQrScannerOpen(false)}
            onScan={(reference) => void lookupPayoutByQr(reference)}
          />
        </>
      ) : null}
    </main>
  );
}