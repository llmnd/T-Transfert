"use client";

import {
  OPERATIONS_PAGE_SIZE,
  ensureSuccess,
  fetchAdminReportData,
  fetchJson,
  formatAmount,
  formatCents,
  parseScaledDecimal,
  type AdminFinancialReport,
  type AdminOperationReportContext,
  type AdminOperationStatusFilter,
  type AgentSummary,
  type AuditEvent,
  type CashAlertSettings,
  type CashAlertsResponse,
  type CashSession,
  type CashSessionPreview,
  type CashSessionStatus,
  type PointSummary,
} from "@/features/workspace/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Banknote,
  ChevronRight,
  Download,
  History,
  LockKeyhole,
  Plus,
  Search,
  Store,
  UnlockKeyhole,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import styles from "@/features/workspace/styles";

/* -------------------------------------------------------------------------- */
/*                          AGENT CASH SESSION PANEL                          */
/* -------------------------------------------------------------------------- */

export function AgentCashSessionPanel({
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
  const [replenishmentAmount, setReplenishmentAmount] = useState("");
  const [replenishmentReason, setReplenishmentReason] = useState("");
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
        if (active)
          onError(
            loadError instanceof Error
              ? loadError.message
              : "Chargement de la session impossible.",
          );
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
        body: JSON.stringify({ point_id: pointId, opening_balance: openingBalance }),
      });
      await ensureSuccess(response, "L’ouverture de la caisse a échoué.");
      onNotice(
        "Session de caisse ouverte. Les opérations en espèces sont maintenant autorisées.",
      );
      setLoading(true);
      setRefreshVersion((version) => version + 1);
    } catch (openError: unknown) {
      onError(
        openError instanceof Error
          ? openError.message
          : "L’ouverture de la caisse a échoué.",
      );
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
      setReplenishmentAmount("");
      setReplenishmentReason("");
      setAdjustments([]);
      setLoading(true);
      setRefreshVersion((version) => version + 1);
    } catch (closeError: unknown) {
      onError(
        closeError instanceof Error
          ? closeError.message
          : "La clôture de la session a échoué.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReplenishment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSession || !currentPreview) return;
    setSubmitting(true);
    onError("");
    try {
      const response = await apiFetch(
        `/api/agent/cash-sessions/${encodeURIComponent(activeSession.id)}/replenishments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({
            amount: replenishmentAmount,
            reason: replenishmentReason,
          }),
        },
      );
      await ensureSuccess(response, "L’approvisionnement de la caisse a échoué.");
      onNotice("Approvisionnement enregistré. Le nouveau solde est disponible.");
      setReplenishmentAmount("");
      setReplenishmentReason("");
      setLoading(true);
      setRefreshVersion((version) => version + 1);
    } catch (replenishmentError: unknown) {
      onError(
        replenishmentError instanceof Error
          ? replenishmentError.message
          : "L’approvisionnement de la caisse a échoué.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const availableBalanceCents = currentPreview
    ? parseScaledDecimal(currentPreview.theoretical_balance, 2) ?? BigInt(0)
    : BigInt(0);
  const theoreticalBalanceCents = currentPreview
    ? availableBalanceCents +
      adjustments.reduce((total, adjustment) => {
        const amount = parseScaledDecimal(adjustment.amount || "0", 2) ?? BigInt(0);
        return total + (adjustment.direction === "in" ? amount : -amount);
      }, BigInt(0))
    : BigInt(0);

  return (
    <div className={styles.contentGrid}>
      <section aria-busy={loading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>
            <Banknote size={22} aria-hidden="true" /> Session de caisse
          </h2>
          <p>
            Ouvrez la caisse en comptant les espèces. À la relève, clôturez la
            session pour que l’agent suivant puisse ouvrir la sienne.
          </p>
        </div>

        {!points.length ? (
          <p className={styles.muted}>
            Aucun point ne vous est affecté. Contactez un administrateur.
          </p>
        ) : (
          <>
            <label className={styles.cashField}>
              <Store size={15} aria-hidden="true" />
              Point de vente
              <select
                onChange={(event) => {
                  setPointId(event.target.value);
                  setReplenishmentAmount("");
                  setReplenishmentReason("");
                  setLoading(true);
                }}
                value={activePointId}
              >
                {points.map((point) => (
                  <option key={point.id} value={point.id}>
                    {point.name} · {point.city}
                  </option>
                ))}
              </select>
            </label>

            {activeSession && !isMySession ? (
              <div className={styles.cashSessionNotice} role="status">
                <div className={styles.cashNoticeIcon}>
                  <LockKeyhole size={20} aria-hidden="true" />
                </div>
                <div>
                  <strong>Caisse déjà ouverte</strong>
                  <span>
                    {activeSession.opened_by.full_name} a ouvert cette session le{" "}
                    {new Date(activeSession.opened_at).toLocaleString("fr-FR")}.
                    Cette personne doit la clôturer avant votre prise de caisse.
                  </span>
                </div>
              </div>
            ) : null}

            {!activeSession ? (
              <form className={styles.form} onSubmit={(event) => void submitOpening(event)}>
                {sessionStatus?.last_closed_session ? (
                  <div className={styles.cashHandoverNotice}>
                    <div className={styles.cashNoticeIcon}>
                      <History size={20} aria-hidden="true" />
                    </div>
                    <div>
                      <strong>
                        Relève de{" "}
                        {sessionStatus.last_closed_session.closed_by?.full_name ??
                          "l’agent précédent"}
                      </strong>
                      <span>
                        Solde de clôture précédent :{" "}
                        {formatAmount(
                          sessionStatus.last_closed_session.counted_balance ?? "0",
                          sessionStatus.last_closed_session.currency,
                        )}
                        . Comptez les espèces présentes pour l’ouverture; tout écart
                        sera tracé.
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className={styles.muted}>
                    Première session pour ce point : saisissez le fonds de caisse
                    physique de départ.
                  </p>
                )}

                <label className={styles.cashAmountField}>
                  <span>Espèces comptées à l’ouverture</span>
                  <div className={styles.cashAmountInput}>
                    <input
                      min="0"
                      onChange={(event) => setOpeningBalance(event.target.value)}
                      required
                      step="0.01"
                      type="number"
                      value={openingBalance}
                    />
                    <span className={styles.cashCurrencyBadge}>
                      {sessionStatus?.last_closed_session?.currency ?? "XOF"}
                    </span>
                  </div>
                </label>

                {sessionStatus?.last_closed_session && openingBalance !== "" ? (
                  <p className={styles.cashVariancePreview}>
                    Écart à la clôture précédente :{" "}
                    <strong>
                      {formatCents(
                        (parseScaledDecimal(openingBalance, 2) ?? BigInt(0)) -
                          (parseScaledDecimal(
                            sessionStatus.last_closed_session.counted_balance ?? "0",
                            2,
                          ) ?? BigInt(0)),
                        sessionStatus.last_closed_session.currency,
                      )}
                    </strong>
                  </p>
                ) : null}

                <button
                  className={styles.primaryButton}
                  disabled={loading || submitting}
                  type="submit"
                >
                  <UnlockKeyhole size={17} aria-hidden="true" />
                  {submitting ? "Ouverture…" : "Ouvrir la caisse"}
                </button>
              </form>
            ) : null}

            {activeSession && isMySession ? (
              <>
                <div className={styles.cashSessionNotice} role="status">
                  <div className={styles.cashNoticeIcon}>
                    <UnlockKeyhole size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Session ouverte · {activeSession.currency}</strong>
                    <span>
                      Depuis le{" "}
                      {new Date(activeSession.opened_at).toLocaleString("fr-FR")} ·
                      fonds compté à l’ouverture :{" "}
                      {formatAmount(
                        activeSession.opening_balance,
                        activeSession.currency,
                      )}
                    </span>
                  </div>
                </div>

                {activeSession.opening_expected_balance !== null &&
                activeSession.opening_variance !== "0.00" ? (
                  <p className={styles.cashSessionVariance}>
                    Écart de relève enregistré :{" "}
                    {formatAmount(activeSession.opening_variance, activeSession.currency)}
                  </p>
                ) : null}

                <div className={styles.cashAvailableBalance} aria-live="polite">
                  <span>Espèces disponibles pour les retraits</span>
                  <strong>
                    {currentPreview
                      ? formatCents(availableBalanceCents, currentPreview.currency)
                      : "—"}
                  </strong>
                </div>

                <div className={styles.cashSummaryGrid}>
                  <div>
                    <span>Dépôts espèces</span>
                    <strong>
                      {currentPreview
                        ? formatAmount(currentPreview.cash_deposits, currentPreview.currency)
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>Paiements et remboursements</span>
                    <strong>
                      {currentPreview
                        ? formatAmount(currentPreview.cash_payouts, currentPreview.currency)
                        : "—"}
                    </strong>
                  </div>
                </div>

                <form
                  className={`${styles.form} ${styles.cashReplenishmentForm}`}
                  onSubmit={(event) => void submitReplenishment(event)}
                >
                  <div className={styles.cashReplenishmentHeading}>
                    <strong>Approvisionner la caisse</strong>
                    <span>
                      Enregistrez les fonds remis à ce point avant de payer un retrait.
                    </span>
                  </div>
                  <label className={styles.cashAmountField}>
                    <span>Montant à ajouter</span>
                    <div className={styles.cashAmountInput}>
                      <input
                        min="0.01"
                        onChange={(event) => setReplenishmentAmount(event.target.value)}
                        required
                        step="0.01"
                        type="number"
                        value={replenishmentAmount}
                      />
                      <span className={styles.cashCurrencyBadge}>
                        {currentPreview?.currency ?? activeSession.currency}
                      </span>
                    </div>
                  </label>
                  <label>
                    <span>Provenance des fonds</span>
                    <input
                      maxLength={500}
                      minLength={3}
                      onChange={(event) => setReplenishmentReason(event.target.value)}
                      placeholder="Ex. fonds remis par l’administrateur"
                      required
                      value={replenishmentReason}
                    />
                  </label>
                  <button
                    className={styles.secondaryButton}
                    disabled={loading || submitting || !currentPreview}
                    type="submit"
                  >
                    <Plus size={16} aria-hidden="true" />
                    {submitting ? "Enregistrement…" : "Enregistrer l’approvisionnement"}
                  </button>
                </form>

                {activeSession.adjustments.filter((item) => item.direction === "in").length ? (
                  <div className={styles.cashReplenishmentHistory}>
                    <strong>Approvisionnements enregistrés</strong>
                    {activeSession.adjustments
                      .filter((item) => item.direction === "in")
                      .map((item) => (
                        <div key={item.id}>
                          <span>{item.reason}</span>
                          <strong>{formatAmount(item.amount, activeSession.currency)}</strong>
                        </div>
                      ))}
                  </div>
                ) : null}

                <form className={styles.form} onSubmit={(event) => void submitClosing(event)}>
                  <section className={styles.cashAdjustments}>
                    <div className={styles.cashAdjustmentHeading}>
                      <div>
                        <strong>Ajustements motivés</strong>
                        <small>Entrée ou sortie hors transferts, avec motif obligatoire.</small>
                      </div>
                      <button
                        className={styles.secondaryButton}
                        onClick={() =>
                          setAdjustments((items) => [
                            ...items,
                            {
                              id: Date.now(),
                              direction: "out",
                              amount: "",
                              reason: "",
                            },
                          ])
                        }
                        type="button"
                      >
                        <Plus size={15} aria-hidden="true" /> Ajouter
                      </button>
                    </div>

                    {adjustments.map((adjustment) => (
                      <div className={styles.cashAdjustmentRow} key={adjustment.id}>
                        <select
                          aria-label="Sens de l’ajustement"
                          onChange={(event) =>
                            setAdjustments((items) =>
                              items.map((item) =>
                                item.id === adjustment.id
                                  ? {
                                      ...item,
                                      direction:
                                        event.target.value === "in" ? "in" : "out",
                                    }
                                  : item,
                              ),
                            )
                          }
                          value={adjustment.direction}
                        >
                          <option value="in">Entrée</option>
                          <option value="out">Sortie</option>
                        </select>
                        <input
                          aria-label="Montant de l’ajustement"
                          min="0.01"
                          onChange={(event) =>
                            setAdjustments((items) =>
                              items.map((item) =>
                                item.id === adjustment.id
                                  ? { ...item, amount: event.target.value }
                                  : item,
                              ),
                            )
                          }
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
                          onChange={(event) =>
                            setAdjustments((items) =>
                              items.map((item) =>
                                item.id === adjustment.id
                                  ? { ...item, reason: event.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Motif obligatoire"
                          required
                          value={adjustment.reason}
                        />
                        <button
                          aria-label="Supprimer l’ajustement"
                          className={styles.iconButton}
                          onClick={() =>
                            setAdjustments((items) =>
                              items.filter((item) => item.id !== adjustment.id),
                            )
                          }
                          type="button"
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </section>

                  <label className={styles.cashAmountField}>
                    <span>Espèces comptées à la clôture</span>
                    <div className={styles.cashAmountInput}>
                      <input
                        min="0"
                        onChange={(event) => setCountedBalance(event.target.value)}
                        required
                        step="0.01"
                        type="number"
                        value={countedBalance}
                      />
                      <span className={styles.cashCurrencyBadge}>
                        {currentPreview?.currency ?? activeSession.currency}
                      </span>
                    </div>
                  </label>

                  <div className={styles.cashTheoreticalBalance}>
                    <span>Solde théorique de la session</span>
                    <strong>
                      {currentPreview
                        ? formatCents(theoreticalBalanceCents, currentPreview.currency)
                        : "—"}
                    </strong>
                  </div>

                  <button
                    className={styles.primaryButton}
                    disabled={loading || submitting || !currentPreview}
                    type="submit"
                  >
                    <LockKeyhole size={17} aria-hidden="true" />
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
          <h2>
            <History size={20} aria-hidden="true" /> Historique des sessions
          </h2>
          <p>Les relais et leurs écarts restent associés à chaque agent.</p>
        </div>
        <div className={styles.list}>
          {(sessionStatus?.history ?? []).map((cashSession) => (
            <article className={styles.listRow} key={cashSession.id}>
              <div>
                <strong>
                  {new Date(cashSession.opened_at).toLocaleString("fr-FR")}
                  {cashSession.variance !== null
                    ? ` · écart ${formatAmount(
                        cashSession.variance,
                        cashSession.currency,
                      )}`
                    : " · en cours"}
                </strong>
                <span>
                  {cashSession.point.name} · ouvert par{" "}
                  {cashSession.opened_by.full_name}
                  {cashSession.counted_balance !== null
                    ? ` · compté ${formatAmount(
                        cashSession.counted_balance,
                        cashSession.currency,
                      )}`
                    : ""}
                </span>
              </div>
              <small>{cashSession.closed_by?.full_name ?? "Session active"}</small>
            </article>
          ))}
          {!sessionStatus?.history.length ? (
            <p className={styles.muted}>Aucune session enregistrée pour ce point.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                     ADMIN FINANCIAL REPORTS PANEL                          */
/* -------------------------------------------------------------------------- */

export function AdminFinancialReportsPanel({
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
  const filtersUnapplied =
    startDate !== appliedRange.startDate ||
    endDate !== appliedRange.endDate ||
    pointFilter !== appliedRange.pointId ||
    agentFilter !== appliedRange.agentId;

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
        setAuditError(
          loadError instanceof Error
            ? loadError.message
            : "Chargement du journal impossible.",
        );
      })
      .finally(() => {
        if (active) setCompletedAuditRequestKey(auditRequestKey);
      });
    return () => {
      active = false;
    };
  }, [
    appliedAuditSearch,
    appliedRange.endDate,
    appliedRange.startDate,
    auditOffset,
    auditRequestKey,
    reloadVersion,
  ]);

  useEffect(() => {
    let active = true;
    fetchJson<CashAlertsResponse>(
      "/api/admin/cash-alerts",
      "Chargement des alertes de caisse impossible.",
    )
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
      const response = await apiFetch(
        `/api/admin/financial-report.csv?${parameters.toString()}`,
      );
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
      onError(
        downloadError instanceof Error
          ? downloadError.message
          : "Export CSV impossible.",
      );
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
        setCashAlerts({ ...cashAlerts, settings: updatedSettings });
      }
      setAlertChangeReason("");
      setAlertsReloadVersion((version) => version + 1);
      onNotice("Les seuils d’alerte de caisse ont été enregistrés.");
    } catch (saveError: unknown) {
      setAlertsError(
        saveError instanceof Error
          ? saveError.message
          : "Enregistrement des alertes impossible.",
      );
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
          <h2>
            <Download size={20} aria-hidden="true" /> Rapport financier
          </h2>
          <p>
            Totaux par période, point, agent et devise. Les dates de rapport sont
            interprétées en UTC.
          </p>
        </div>
        <form
          className={styles.reportFilters}
          onSubmit={(event) => {
            event.preventDefault();
            void loadReport();
          }}
        >
          <label>
            Du
            <input
              onChange={(event) => setStartDate(event.target.value)}
              required
              type="date"
              value={startDate}
            />
          </label>
          <label>
            Au
            <input
              onChange={(event) => setEndDate(event.target.value)}
              required
              type="date"
              value={endDate}
            />
          </label>
          <label>
            Point de vente
            <select
              onChange={(event) => setPointFilter(event.target.value)}
              value={pointFilter}
            >
              <option value="">Tous les points</option>
              {points.map((point) => (
                <option key={point.id} value={point.id}>
                  {point.name} · {point.city}
                </option>
              ))}
            </select>
          </label>
          <label>
            Agent
            <select
              onChange={(event) => setAgentFilter(event.target.value)}
              value={agentFilter}
            >
              <option value="">Tous les agents</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.full_name}
                </option>
              ))}
            </select>
          </label>
          <button className={styles.secondaryButton} disabled={loading} type="submit">
            <Search size={16} /> Appliquer
          </button>
          <button
            className={styles.primaryButton}
            disabled={loading || csvLoading || filtersUnapplied || !report}
            onClick={() => void downloadCsv()}
            type="button"
          >
            <Download size={16} /> {csvLoading ? "Export en cours…" : "Exporter CSV"}
          </button>
        </form>
        {filtersUnapplied ? (
          <p className={styles.muted}>
            Appliquez les filtres modifiés avant d’exporter pour garder le même
            périmètre que le rapport.
          </p>
        ) : null}
      </section>

      <section aria-busy={alertsLoading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Alertes de caisse</h2>
          <p>
            Les alertes sont visibles ici pour les écarts dépassant les seuils et les
            sessions trop anciennes.
          </p>
        </div>
        {alertsLoading && !cashAlerts ? (
          <p className={styles.muted}>Chargement des alertes…</p>
        ) : null}
        {alertsError ? (
          <p className={styles.alert} role="alert">
            {alertsError}
          </p>
        ) : null}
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
                <span>
                  {alert.point.name} · {alert.point.city} · {alert.currency}
                </span>
                <small>
                  {alert.opened_by.full_name} · ouverte le{" "}
                  {new Date(alert.opened_at).toLocaleString("fr-FR")}
                </small>
              </div>
              <strong
                className={
                  alert.type === "open_session" ? "" : styles.cashAlertAmount
                }
              >
                {alert.type === "open_session"
                  ? `${alert.elapsed_hours ?? 0} h ouverts · seuil ${alert.threshold ?? "0"} h`
                  : formatAmount(alert.amount ?? "0", alert.currency)}
              </strong>
            </article>
          ))}
          {cashAlerts && !cashAlerts.alerts.length ? (
            <p className={styles.cashAlertsClear}>
              Aucune alerte de caisse selon les seuils actuels.
            </p>
          ) : null}
        </div>
        <form
          className={styles.cashAlertSettings}
          onSubmit={(event) => void saveCashAlertSettings(event)}
        >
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
          <button
            className={styles.secondaryButton}
            disabled={alertsSaving}
            type="submit"
          >
            {alertsSaving ? "Enregistrement…" : "Enregistrer les seuils"}
          </button>
        </form>
        {cashAlerts?.settings.updated_at ? (
          <p className={styles.cashAlertUpdated}>
            Modifié par{" "}
            {cashAlerts.settings.updated_by?.full_name ?? "un administrateur"} le{" "}
            {new Date(cashAlerts.settings.updated_at).toLocaleString("fr-FR")}
          </p>
        ) : null}
      </section>

      <section aria-busy={loading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Dépôts, frais et statuts</h2>
        </div>
        <div className={styles.reportTableWrap}>
          <table className={styles.reportTable}>
            <thead>
              <tr>
                <th>Point</th>
                <th>Agent</th>
                <th>Devise</th>
                <th>Opérations</th>
                <th>Payées</th>
                <th>En attente</th>
                <th>Annulées</th>
                <th>Remboursées</th>
                <th>Encaissé au dépôt</th>
                <th>Frais</th>
              </tr>
            </thead>
            <tbody>
              {report?.operations.map((row) => (
                <tr key={`${row.point_id}-${row.agent_id}-${row.currency}`}>
                  <td>
                    {row.point_name} · {row.city}
                  </td>
                  <td>{row.agent_name}</td>
                  <td>{row.currency}</td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() =>
                        openDepositOperations(row, "all", "tous statuts")
                      }
                      type="button"
                    >
                      {row.operations}
                    </button>
                  </td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() => openDepositOperations(row, "paid", "payées")}
                      type="button"
                    >
                      {row.paid}
                    </button>
                  </td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() =>
                        openDepositOperations(row, "awaiting_payout", "en attente")
                      }
                      type="button"
                    >
                      {row.pending}
                    </button>
                  </td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() =>
                        openDepositOperations(row, "cancelled", "annulées")
                      }
                      type="button"
                    >
                      {row.cancelled}
                    </button>
                  </td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() =>
                        openDepositOperations(row, "cancelled_refunded", "remboursées")
                      }
                      type="button"
                    >
                      {row.refunded}
                    </button>
                  </td>
                  <td>{formatAmount(row.cash_collected, row.currency)}</td>
                  <td>{formatAmount(row.fees, row.currency)}</td>
                </tr>
              ))}
              {loading && !report ? (
                <tr>
                  <td colSpan={10}>Chargement du rapport…</td>
                </tr>
              ) : null}
              {report && !report.operations.length ? (
                <tr>
                  <td colSpan={10}>Aucun dépôt sur cette période.</td>
                </tr>
              ) : null}
              {!loading && !report ? (
                <tr>
                  <td colSpan={10}>
                    Rapport indisponible. Vérifiez votre connexion puis réessayez.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Paiements confirmés</h2>
          <p>Espèces et paiements Wave, par point de retrait et devise.</p>
        </div>
        <div className={styles.reportTableWrap}>
          <table className={styles.reportTable}>
            <thead>
              <tr>
                <th>Point de retrait</th>
                <th>Agent</th>
                <th>Devise</th>
                <th>Mode</th>
                <th>Opérations</th>
                <th>Montant payé</th>
              </tr>
            </thead>
            <tbody>
              {report?.payouts.map((row) => (
                <tr key={`${row.point_id}-${row.currency}-${row.payout_method}`}>
                  <td>
                    {row.point_name} · {row.city}
                  </td>
                  <td>{row.agent_name}</td>
                  <td>{row.currency}</td>
                  <td>{row.payout_method === "wave" ? "Wave" : "Espèces"}</td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() => openPayoutOperations(row)}
                      type="button"
                    >
                      {row.operations}
                    </button>
                  </td>
                  <td>
                    <button
                      className={styles.reportDrilldownButton}
                      onClick={() => openPayoutOperations(row)}
                      type="button"
                    >
                      {formatAmount(row.paid_amount, row.currency)}
                    </button>
                  </td>
                </tr>
              ))}
              {loading && !report ? (
                <tr>
                  <td colSpan={6}>Chargement du rapport…</td>
                </tr>
              ) : null}
              {report && !report.payouts.length ? (
                <tr>
                  <td colSpan={6}>Aucun paiement sur cette période.</td>
                </tr>
              ) : null}
              {!loading && !report ? (
                <tr>
                  <td colSpan={6}>
                    Rapport indisponible. Vérifiez votre connexion puis réessayez.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-busy={loading} className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Sessions de caisse</h2>
          <p>
            Relèves par agent, mouvements en espèces et écarts. Ouvrez une fiche
            pour consulter tous les détails.
          </p>
        </div>
        <div className={styles.cashReportList}>
          {report?.cash_sessions.map((cashSession) => (
            <article className={styles.cashReportCard} key={cashSession.id}>
              <div className={styles.cashReportHeading}>
                <div>
                  <h3>{cashSession.point.name}</h3>
                  <span>
                    {cashSession.point.city} · {cashSession.currency}
                  </span>
                </div>
                <span
                  className={
                    cashSession.closed_at ? styles.statusInactive : styles.statusActive
                  }
                >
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
                  <strong>
                    {new Date(cashSession.opened_at).toLocaleString("fr-FR")}
                  </strong>
                </div>
              </div>
              <div className={styles.cashReportSummary}>
                <div>
                  <span>Fonds d’ouverture</span>
                  <strong>
                    {formatAmount(cashSession.opening_balance, cashSession.currency)}
                  </strong>
                </div>
                <div>
                  <span>Dépôts espèces</span>
                  <strong>
                    {formatAmount(cashSession.cash_deposits, cashSession.currency)}
                  </strong>
                </div>
                <div>
                  <span>Sorties espèces</span>
                  <strong>
                    {formatAmount(cashSession.cash_payouts, cashSession.currency)}
                  </strong>
                </div>
              </div>
              {cashSession.opening_expected_balance !== null ? (
                <p className={styles.cashReportHandover}>
                  Clôture précédente :{" "}
                  {formatAmount(
                    cashSession.opening_expected_balance,
                    cashSession.currency,
                  )}
                  <span>
                    {" "}
                    · Écart à la relève :{" "}
                    {formatAmount(cashSession.opening_variance, cashSession.currency)}
                  </span>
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
          {loading && !report ? (
            <p className={styles.muted}>Chargement des sessions de caisse…</p>
          ) : null}
          {report && !report.cash_sessions.length ? (
            <p className={styles.muted}>Aucune session de caisse sur cette période.</p>
          ) : null}
          {!loading && !report ? (
            <p className={styles.muted}>
              Rapport indisponible. Vérifiez votre connexion puis réessayez.
            </p>
          ) : null}
        </div>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Anciennes clôtures quotidiennes</h2>
          <p>
            Historique des clôtures enregistrées avant la mise en place des sessions
            par agent.
          </p>
        </div>
        <div className={styles.reportTableWrap}>
          <table className={styles.reportTable}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Point</th>
                <th>Devise</th>
                <th>Agent</th>
                <th>Solde d’ouverture</th>
                <th>Dépôts espèces</th>
                <th>Paiements espèces</th>
                <th>Ajustements nets</th>
                <th>Solde théorique</th>
                <th>Compté</th>
                <th>Écart</th>
              </tr>
            </thead>
            <tbody>
              {report?.cash_closings.map((closing) => (
                <tr key={closing.id}>
                  <td>{closing.business_date}</td>
                  <td>
                    {closing.point.name} · {closing.point.city}
                  </td>
                  <td>{closing.currency}</td>
                  <td>{closing.closed_by.full_name}</td>
                  <td>{formatAmount(closing.opening_balance, closing.currency)}</td>
                  <td>{formatAmount(closing.cash_deposits, closing.currency)}</td>
                  <td>{formatAmount(closing.cash_payouts, closing.currency)}</td>
                  <td>
                    {formatAmount(closing.adjustment_total, closing.currency)}
                    {closing.adjustments.map((adjustment) => (
                      <small key={adjustment.id}>
                        {adjustment.direction === "in" ? "Entrée" : "Sortie"} ·{" "}
                        {formatAmount(adjustment.amount, closing.currency)} ·{" "}
                        {adjustment.reason}
                      </small>
                    ))}
                  </td>
                  <td>{formatAmount(closing.theoretical_balance, closing.currency)}</td>
                  <td>{formatAmount(closing.counted_balance, closing.currency)}</td>
                  <td>{formatAmount(closing.variance, closing.currency)}</td>
                </tr>
              ))}
              {loading && !report ? (
                <tr>
                  <td colSpan={11}>Chargement du rapport…</td>
                </tr>
              ) : null}
              {report && !report.cash_closings.length ? (
                <tr>
                  <td colSpan={11}>Aucune clôture sur cette période.</td>
                </tr>
              ) : null}
              {!loading && !report ? (
                <tr>
                  <td colSpan={11}>
                    Rapport indisponible. Vérifiez votre connexion puis réessayez.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <h2>Journal des actions sensibles</h2>
          <p>
            Qui a fait quoi, quand et pourquoi. La période suit les dates du rapport
            financier.
          </p>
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
        {auditError ? (
          <p className={styles.alert} role="alert">
            {auditError}
          </p>
        ) : null}
        <div className={styles.list}>
          {auditEvents.map((event) => (
            <article className={styles.listRow} key={event.id}>
              <div>
                <strong>{event.action.replace(/_/g, " ")}</strong>
                <span>
                  {event.actor.full_name} · {event.entity_type} ·{" "}
                  {event.entity_id ?? "—"}
                </span>
                <details className={styles.auditEventDetails}>
                  <summary>Voir les détails et le motif</summary>
                  {Object.keys(event.details).length ? (
                    <dl>
                      {Object.entries(event.details).map(([key, value]) => (
                        <div key={key}>
                          <dt>{key.replace(/_/g, " ")}</dt>
                          <dd>
                            {typeof value === "object" && value !== null
                              ? JSON.stringify(value)
                              : String(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p>Aucun détail complémentaire n’a été enregistré.</p>
                  )}
                </details>
              </div>
              <time dateTime={event.created_at}>
                {new Date(event.created_at).toLocaleString("fr-FR")}
              </time>
            </article>
          ))}
          {!auditLoading && !auditError && !auditEvents.length ? (
            <p className={styles.muted}>
              Aucune action sensible enregistrée sur cette période.
            </p>
          ) : null}
        </div>
        {auditTotal > OPERATIONS_PAGE_SIZE ? (
          <nav
            aria-label="Pagination du journal d’audit"
            className={styles.adminOperationsPagination}
          >
            <button
              className={styles.secondaryButton}
              disabled={auditLoading || auditOffset === 0}
              onClick={() =>
                setAuditOffset((offset) => Math.max(0, offset - OPERATIONS_PAGE_SIZE))
              }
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
              disabled={
                auditLoading || auditOffset + OPERATIONS_PAGE_SIZE >= auditTotal
              }
              onClick={() =>
                setAuditOffset((offset) => offset + OPERATIONS_PAGE_SIZE)
              }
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

/* -------------------------------------------------------------------------- */
/*                     ADMIN CASH SESSION DETAILS DIALOG                      */
/* -------------------------------------------------------------------------- */

export function AdminCashSessionDetailsDialog({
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
              <span>
                {cashSession.point.city} · Session {cashSession.id.slice(0, 8)}
              </span>
            </div>
            <span
              className={
                cashSession.closed_at ? styles.statusInactive : styles.statusActive
              }
            >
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
              <div>
                <span>Ouverte par</span>
                <strong>{cashSession.opened_by.full_name}</strong>
                <small>{cashSession.opened_by.phone}</small>
              </div>
              <div>
                <span>Ouverture</span>
                <strong>
                  {new Date(cashSession.opened_at).toLocaleString("fr-FR")}
                </strong>
              </div>
              <div>
                <span>Fermée par</span>
                <strong>{cashSession.closed_by?.full_name ?? "Session toujours active"}</strong>
              </div>
              <div>
                <span>Clôture</span>
                <strong>
                  {cashSession.closed_at
                    ? new Date(cashSession.closed_at).toLocaleString("fr-FR")
                    : "—"}
                </strong>
              </div>
            </div>
          </section>
          <section className={styles.cashSessionDialogSection}>
            <h3>Rapprochement de caisse</h3>
            <div className={styles.cashSessionDialogGrid}>
              <div>
                <span>Fonds compté à l’ouverture</span>
                <strong>
                  {formatAmount(cashSession.opening_balance, cashSession.currency)}
                </strong>
              </div>
              <div>
                <span>Clôture précédente</span>
                <strong>
                  {cashSession.opening_expected_balance === null
                    ? "Première session"
                    : formatAmount(
                        cashSession.opening_expected_balance,
                        cashSession.currency,
                      )}
                </strong>
              </div>
              <div>
                <span>Écart à la relève</span>
                <strong>
                  {formatAmount(cashSession.opening_variance, cashSession.currency)}
                </strong>
              </div>
              <div>
                <span>Dépôts espèces</span>
                <strong>
                  {formatAmount(cashSession.cash_deposits, cashSession.currency)}
                </strong>
              </div>
              <div>
                <span>Paiements et remboursements</span>
                <strong>
                  {formatAmount(cashSession.cash_payouts, cashSession.currency)}
                </strong>
              </div>
              <div>
                <span>Ajustements nets</span>
                <strong>
                  {cashSession.adjustment_total === null
                    ? "—"
                    : formatAmount(
                        cashSession.adjustment_total,
                        cashSession.currency,
                      )}
                </strong>
              </div>
              <div>
                <span>Solde théorique</span>
                <strong>
                  {cashSession.theoretical_balance === null
                    ? "Session en cours"
                    : formatAmount(
                        cashSession.theoretical_balance,
                        cashSession.currency,
                      )}
                </strong>
              </div>
              <div>
                <span>Compté à la clôture</span>
                <strong>
                  {cashSession.counted_balance === null
                    ? "—"
                    : formatAmount(cashSession.counted_balance, cashSession.currency)}
                </strong>
              </div>
              <div>
                <span>Écart à la clôture</span>
                <strong>
                  {cashSession.variance === null
                    ? "—"
                    : formatAmount(cashSession.variance, cashSession.currency)}
                </strong>
              </div>
            </div>
          </section>
          <section className={styles.cashSessionDialogSection}>
            <h3>Ajustements motivés</h3>
            {cashSession.adjustments.length ? (
              <ul className={styles.cashReportAdjustments}>
                {cashSession.adjustments.map((adjustment) => (
                  <li key={adjustment.id}>
                    {adjustment.direction === "in" ? "Entrée" : "Sortie"} ·{" "}
                    {formatAmount(adjustment.amount, cashSession.currency)} ·{" "}
                    {adjustment.reason}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.cashSessionDialogEmpty}>
                Aucun ajustement enregistré pour cette session.
              </p>
            )}
          </section>
          <footer className={styles.cashSessionDialogFooter}>
            <button className={styles.primaryButton} onClick={onClose} type="button">
              Fermer
            </button>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}