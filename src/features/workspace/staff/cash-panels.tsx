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
  ChevronRight,
  Download,
  History,
  LoaderCircle,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  UnlockKeyhole,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import styles from "@/features/workspace/styles";

/* -------------------------------------------------------------------------- */
/*                                  HELPERS                                   */
/* -------------------------------------------------------------------------- */

const ZERO = BigInt(0);

const shortDateTime = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const fullDateTime = (value: string) => new Date(value).toLocaleString("fr-FR");

function useDialogSync(ref: { current: HTMLDialogElement | null }, open: boolean) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open, ref]);
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
function daysAgo(count: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - count);
  return isoDay(date);
}

/* -------------------------------------------------------------------------- */
/*                          AGENT CASH SESSION PANEL                          */
/* -------------------------------------------------------------------------- */

type CashView = "none" | "replenish" | "close";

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
  const [openedSessions, setOpenedSessions] = useState<CashSession[]>([]);
  const [openedSessionsLoadError, setOpenedSessionsLoadError] = useState(false);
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
  const [sessionLoadError, setSessionLoadError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [view, setView] = useState<CashView>("none");
  const [historyOpen, setHistoryOpen] = useState(false);
  const closeDialogRef = useRef<HTMLDialogElement>(null);

  const formerOpenSessions = openedSessions.filter(
    (cashSession) => !points.some((point) => point.id === cashSession.point.id),
  );
  const cashPoints = [
    ...points,
    ...formerOpenSessions
      .map((cashSession) => cashSession.point)
      .filter(
        (point, index, availablePoints) =>
          availablePoints.findIndex((item) => item.id === point.id) === index,
      ),
  ];
  const selectedPoint = cashPoints.find((item) => item.id === pointId) ?? cashPoints[0] ?? null;
  const activePointId = selectedPoint?.id ?? "";
  const isAssignedPoint = points.some((point) => point.id === activePointId);
  const activeSession = sessionStatus?.active_session ?? null;
  const isMySession = activeSession?.opened_by.id === userId;
  const currentPreview =
    preview?.pointId === activePointId && preview.sessionId === activeSession?.id
      ? preview.data
      : null;

  useEffect(() => {
    let active = true;
    fetchJson<CashSession[]>(
      "/api/agent/cash-sessions/opened-by-me",
      "Chargement de vos sessions à clôturer impossible.",
    )
      .then((sessions) => {
        if (!active) return;
        setOpenedSessions(sessions);
        setOpenedSessionsLoadError(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setOpenedSessions([]);
        setOpenedSessionsLoadError(true);
        onError(
          loadError instanceof Error
            ? loadError.message
            : "Chargement de vos sessions à clôturer impossible.",
        );
      });

    return () => {
      active = false;
    };
  }, [onError, refreshVersion]);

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
        setSessionLoadError(false);
        onError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setSessionLoadError(true);
          onError(
            loadError instanceof Error
              ? loadError.message
              : "Chargement de la session impossible.",
          );
        }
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
    if (!activePointId || !isAssignedPoint) {
      onError("Sélectionnez un point de vente qui vous est affecté.");
      return;
    }
    setSubmitting(true);
    onError("");
    try {
      const response = await apiFetch("/api/agent/cash-sessions/open", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          point_id: activePointId,
          opening_balance: openingBalance,
        }),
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
      setView("none");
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
    if (!activeSession || !currentPreview || !isAssignedPoint) return;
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
      setView("none");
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
    ? parseScaledDecimal(currentPreview.theoretical_balance, 2) ?? ZERO
    : ZERO;
  const theoreticalBalanceCents = currentPreview
    ? availableBalanceCents +
      adjustments.reduce((total, adjustment) => {
        const amount = parseScaledDecimal(adjustment.amount || "0", 2) ?? ZERO;
        return total + (adjustment.direction === "in" ? amount : -amount);
      }, ZERO)
    : ZERO;
  const closingVarianceCents =
    countedBalance !== ""
      ? (parseScaledDecimal(countedBalance, 2) ?? ZERO) - theoreticalBalanceCents
      : null;
  const currency = currentPreview?.currency ?? activeSession?.currency ?? "XOF";
  const replenishments =
    activeSession?.adjustments.filter((item) => item.direction === "in") ?? [];

  useDialogSync(closeDialogRef, view === "close");

  function changePoint(value: string) {
    setPointId(value);
    setReplenishmentAmount("");
    setReplenishmentReason("");
    setSessionLoadError(false);
    setView("none");
    setLoading(true);
  }

  function retrySessionLoad() {
    setSessionLoadError(false);
    setOpenedSessionsLoadError(false);
    setLoading(true);
    setRefreshVersion((version) => version + 1);
  }

  return (
    <section aria-busy={loading} className={`${styles.panel} ${styles.cashPanel}`}>
      <div className={styles.cashPanelHeader}>
        <div className={styles.panelHeading}>
          <h2>Caisse</h2>
          <p>Comptez les espèces à l’ouverture et à la relève.</p>
        </div>
        {cashPoints.length > 1 ? (
          <select
            aria-label="Point de vente"
            className={styles.cashPointSelect}
            onChange={(event) => changePoint(event.target.value)}
            value={activePointId}
          >
            {cashPoints.map((point) => (
              <option key={point.id} value={point.id}>
                {point.name} · {point.city}
                {points.some((assignedPoint) => assignedPoint.id === point.id)
                  ? ""
                  : " · clôture en attente"}
              </option>
            ))}
          </select>
        ) : selectedPoint ? (
          <span className={styles.cashPointName}>
            {selectedPoint.name} · {selectedPoint.city}
          </span>
        ) : null}
      </div>

      {openedSessionsLoadError ? (
        <div className={styles.cashLoadError} role="alert">
          <p>
            Impossible de vérifier vos anciennes sessions ouvertes. Réessayez avant
            toute opération de caisse.
          </p>
          <button
            className={styles.secondaryButton}
            onClick={retrySessionLoad}
            type="button"
          >
            <RefreshCw aria-hidden="true" size={16} />
            Réessayer
          </button>
        </div>
      ) : null}

      {formerOpenSessions
        .filter((cashSession) => cashSession.point.id !== activePointId)
        .map((cashSession) => (
          <div className={styles.cashHandoverNotice} key={cashSession.id} role="status">
            <span className={styles.cashNoticeIcon}>
              <History size={20} aria-hidden="true" />
            </span>
            <div>
              <strong>Clôture requise · {cashSession.point.name}</strong>
              <span>
                Session ouverte le {fullDateTime(cashSession.opened_at)} sur une
                ancienne affectation.
              </span>
              <button
                className={styles.cashHistoryButton}
                onClick={() => changePoint(cashSession.point.id)}
                type="button"
              >
                Accéder à la clôture
              </button>
            </div>
          </div>
        ))}

      {!cashPoints.length ? (
        <p className={styles.opsEmpty}>
          Aucun point ne vous est affecté. Contactez un administrateur.
        </p>
      ) : loading ? (
        <div className={styles.cashLoadingState} role="status">
          <LoaderCircle
            aria-hidden="true"
            className={styles.cashLoadingIcon}
            size={22}
          />
          <div>
            <strong>Vérification de la caisse</strong>
            <span>Nous recherchons une session ouverte pour ce point.</span>
          </div>
        </div>
      ) : sessionLoadError ? (
        <div className={styles.cashLoadError} role="alert">
          <p>
            Impossible de vérifier la caisse. Réessayez avant d’ouvrir une session ou
            d’effectuer un retrait.
          </p>
          <button
            className={styles.secondaryButton}
            onClick={retrySessionLoad}
            type="button"
          >
            <RefreshCw aria-hidden="true" size={16} />
            Réessayer
          </button>
        </div>
      ) : (
        <>
          {/* Caisse tenue par un autre agent */}
          {activeSession && !isMySession ? (
            <div className={styles.cashSessionNotice} role="status">
              <span className={styles.cashNoticeIcon}>
                <LockKeyhole size={20} aria-hidden="true" />
              </span>
              <div>
                <strong>Caisse déjà ouverte</strong>
                <span>
                  {activeSession.opened_by.full_name} l’a ouverte le{" "}
                  {fullDateTime(activeSession.opened_at)}. Elle doit la clôturer avant
                  votre prise de caisse.
                </span>
              </div>
            </div>
          ) : null}

          {/* Aucune session : ouverture */}
          {!activeSession && isAssignedPoint ? (
            <form className={styles.form} onSubmit={(event) => void submitOpening(event)}>
              {sessionStatus?.last_closed_session ? (
                <div className={styles.cashHandoverNotice}>
                  <span className={styles.cashNoticeIcon}>
                    <History size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>
                      Relève de{" "}
                      {sessionStatus.last_closed_session.closed_by?.full_name ??
                        "l’agent précédent"}
                    </strong>
                    <span>
                      Clôture précédente :{" "}
                      {formatAmount(
                        sessionStatus.last_closed_session.counted_balance ?? "0",
                        sessionStatus.last_closed_session.currency,
                      )}
                      . Tout écart sera tracé.
                    </span>
                  </div>
                </div>
              ) : (
                <p className={styles.muted}>
                  Première session sur ce point : saisissez le fonds de caisse de départ.
                </p>
              )}

              <label className={styles.cashAmountField}>
                <span>Espèces comptées à l’ouverture</span>
                <div className={styles.cashAmountInput}>
                  <input
                    inputMode="decimal"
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
                  Écart avec la clôture précédente{" "}
                  <strong>
                    {formatCents(
                      (parseScaledDecimal(openingBalance, 2) ?? ZERO) -
                        (parseScaledDecimal(
                          sessionStatus.last_closed_session.counted_balance ?? "0",
                          2,
                        ) ?? ZERO),
                      sessionStatus.last_closed_session.currency,
                    )}
                  </strong>
                </p>
              ) : null}

              <button
                className={styles.primaryButton}
                disabled={loading || submitting || openedSessionsLoadError}
                type="submit"
              >
                <UnlockKeyhole size={17} aria-hidden="true" />
                {submitting ? "Ouverture…" : "Ouvrir la caisse"}
              </button>
            </form>
          ) : null}

          {/* Ma session : tableau de bord de caisse */}
          {activeSession && isMySession ? (
            <>
              {!isAssignedPoint ? (
                <div className={styles.cashHandoverNotice} role="status">
                  <span className={styles.cashNoticeIcon}>
                    <LockKeyhole size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>Session d’une ancienne affectation</strong>
                    <span>
                      Vous pouvez clôturer cette session, mais aucune nouvelle
                      opération ni aucun approvisionnement n’est autorisé sur ce point.
                    </span>
                  </div>
                </div>
              ) : null}
              <div aria-live="polite" className={styles.cashHero}>
                <small>
                  {isAssignedPoint
                    ? "Espèces disponibles pour les retraits"
                    : "Solde théorique à clôturer"}
                </small>
                <strong>
                  {currentPreview
                    ? formatCents(availableBalanceCents, currentPreview.currency)
                    : "—"}
                </strong>
                <span>
                  Ouverte le {shortDateTime(activeSession.opened_at)} · fonds de
                  départ{" "}
                  {formatAmount(activeSession.opening_balance, activeSession.currency)}
                </span>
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

              {activeSession.opening_expected_balance !== null &&
              activeSession.opening_variance !== "0.00" ? (
                <p className={styles.cashSessionVariance}>
                  Écart de relève enregistré :{" "}
                  {formatAmount(activeSession.opening_variance, activeSession.currency)}
                </p>
              ) : null}

              <div
                className={styles.cashActions}
                data-single-action={!isAssignedPoint}
                role="group"
                aria-label="Actions de caisse"
              >
                {isAssignedPoint ? (
                  <button
                    aria-expanded={view === "replenish"}
                    className={styles.cashActionButton}
                    data-active={view === "replenish"}
                    onClick={() => setView(view === "replenish" ? "none" : "replenish")}
                    type="button"
                  >
                    <Plus size={17} aria-hidden="true" /> Approvisionner
                  </button>
                ) : null}
                <button
                  aria-expanded={view === "close"}
                  className={styles.cashActionButton}
                  data-active={view === "close"}
                  onClick={() => setView(view === "close" ? "none" : "close")}
                  type="button"
                >
                  <LockKeyhole size={17} aria-hidden="true" /> Clôturer
                </button>
              </div>

              {view === "replenish" ? (
                <form
                  className={`${styles.form} ${styles.cashSubForm}`}
                  onSubmit={(event) => void submitReplenishment(event)}
                >
                  <p className={styles.muted}>
                    Enregistrez les fonds remis à ce point avant de payer un retrait.
                  </p>
                  <label className={styles.cashAmountField}>
                    <span>Montant à ajouter</span>
                    <div className={styles.cashAmountInput}>
                      <input
                        inputMode="decimal"
                        min="0.01"
                        onChange={(event) => setReplenishmentAmount(event.target.value)}
                        required
                        step="0.01"
                        type="number"
                        value={replenishmentAmount}
                      />
                      <span className={styles.cashCurrencyBadge}>{currency}</span>
                    </div>
                  </label>
                  <label>
                    Provenance des fonds
                    <input
                      className={styles.cashProvenanceInput}
                      maxLength={500}
                      minLength={3}
                      onChange={(event) => setReplenishmentReason(event.target.value)}
                      placeholder="Ex. fonds remis par l’administrateur"
                      required
                      value={replenishmentReason}
                    />
                  </label>
                  <button
                    className={styles.primaryButton}
                    disabled={loading || submitting || !currentPreview}
                    type="submit"
                  >
                    {submitting ? "Enregistrement…" : "Enregistrer l’approvisionnement"}
                  </button>

                  {replenishments.length ? (
                    <div className={styles.cashReplenishmentHistory}>
                      <strong>Déjà enregistrés sur cette session</strong>
                      {replenishments.map((item) => (
                        <div key={item.id}>
                          <span>{item.reason}</span>
                          <strong>{formatAmount(item.amount, activeSession.currency)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </form>
              ) : null}

              {view === "close" ? (
                <dialog
                  aria-labelledby="cash-close-title"
                  className={styles.cashSessionDialog}
                  onCancel={(event) => {
                    event.preventDefault();
                    setView("none");
                  }}
                  onClick={(event) => {
                    if (event.target === event.currentTarget) setView("none");
                  }}
                  onClose={() => setView("none")}
                  ref={closeDialogRef}
                >
                  <div className={styles.cashSessionDialogContent}>
                    <header className={styles.cashSessionDialogHeader}>
                      <div>
                        <p>Clôture de caisse · {currency}</p>
                        <h2 id="cash-close-title">Vérifiez les mouvements</h2>
                        <span>
                          {activeSession.point.name} · ouverte le{" "}
                          {fullDateTime(activeSession.opened_at)}
                        </span>
                      </div>
                      <button
                        aria-label="Fermer la clôture"
                        className={styles.cashSessionDialogClose}
                        onClick={() => setView("none")}
                        type="button"
                      >
                        <X aria-hidden="true" size={18} />
                      </button>
                    </header>

                    <section className={styles.cashSessionDialogSection}>
                      <h3>Récapitulatif des mouvements</h3>
                      <div className={styles.cashSessionDialogGrid}>
                        <div>
                          <span>Fonds à l’ouverture</span>
                          <strong>{formatAmount(activeSession.opening_balance, currency)}</strong>
                        </div>
                        <div>
                          <span>Dépôts encaissés en espèces</span>
                          <strong>
                            {currentPreview
                              ? formatAmount(currentPreview.cash_deposits, currency)
                              : "—"}
                          </strong>
                        </div>
                        <div>
                          <span>Retraits et remboursements espèces</span>
                          <strong>
                            {currentPreview
                              ? formatAmount(currentPreview.cash_payouts, currency)
                              : "—"}
                          </strong>
                        </div>
                        <div>
                          <span>Entrées / sorties déjà enregistrées</span>
                          <strong>
                            {currentPreview
                              ? formatAmount(currentPreview.adjustment_total, currency)
                              : "—"}
                          </strong>
                        </div>
                        <div>
                          <span>Paiements Wave · hors espèces</span>
                          <strong>
                            {typeof currentPreview?.wave_payouts === "string"
                              ? formatAmount(currentPreview.wave_payouts, currency)
                              : "Indisponible"}
                          </strong>
                        </div>
                        <div className={styles.cashCloseTheoretical}>
                          <span>Solde espèces théorique</span>
                          <strong>
                            {currentPreview
                              ? formatCents(theoreticalBalanceCents, currency)
                              : "—"}
                          </strong>
                        </div>
                      </div>
                    </section>

                    {activeSession.adjustments.length ? (
                      <section className={styles.cashSessionDialogSection}>
                        <h3>Approvisionnements et mouvements déjà saisis</h3>
                        <ul className={styles.cashReportAdjustments}>
                          {activeSession.adjustments.map((item) => (
                            <li key={item.id}>
                              <span>
                                {item.direction === "in"
                                  ? "Entrée / approvisionnement"
                                  : "Sortie"}{" "}
                                ·{" "}
                                {formatAmount(item.amount, currency)} · {item.reason}
                              </span>
                              <time dateTime={item.created_at}>
                                {fullDateTime(item.created_at)}
                              </time>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ) : null}

                    <form
                      className={`${styles.form} ${styles.cashSubForm}`}
                      onSubmit={(event) => void submitClosing(event)}
                    >
                      <label className={styles.cashAmountField}>
                        <span>Espèces réellement comptées</span>
                        <div className={styles.cashAmountInput}>
                          <input
                            autoFocus
                            inputMode="decimal"
                            min="0"
                            onChange={(event) => setCountedBalance(event.target.value)}
                            required
                            step="0.01"
                            type="number"
                            value={countedBalance}
                          />
                          <span className={styles.cashCurrencyBadge}>{currency}</span>
                        </div>
                      </label>

                      {closingVarianceCents !== null && currentPreview ? (
                        <p
                          className={styles.cashVariancePreview}
                          data-tone={closingVarianceCents === ZERO ? "ok" : "warn"}
                        >
                          {closingVarianceCents === ZERO
                            ? "Aucun écart : la caisse est juste."
                            : "Écart constaté "}
                          {closingVarianceCents === ZERO ? null : (
                            <strong>
                              {formatCents(closingVarianceCents, currency)}
                            </strong>
                          )}
                        </p>
                      ) : null}

                      <section className={styles.cashAdjustments}>
                        <div className={styles.cashAdjustmentHeading}>
                          <div>
                            <strong>Entrées et sorties à déclarer</strong>
                            <small>
                              Indiquez chaque mouvement hors transferts et son motif.
                            </small>
                          </div>
                          <button
                            className={styles.secondaryButton}
                            onClick={() =>
                              setAdjustments((items) => [
                                ...items,
                                { id: Date.now(), direction: "out", amount: "", reason: "" },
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
                              inputMode="decimal"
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
                              <X size={16} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </section>

                      <footer className={styles.cashSessionDialogFooter}>
                        <button
                          className={styles.secondaryButton}
                          onClick={() => setView("none")}
                          type="button"
                        >
                          Annuler
                        </button>
                        <button
                          className={styles.primaryButton}
                          disabled={loading || submitting || !currentPreview}
                          type="submit"
                        >
                          <LockKeyhole size={17} aria-hidden="true" />
                          {submitting ? "Clôture…" : "Confirmer la clôture"}
                        </button>
                      </footer>
                    </form>
                  </div>
                </dialog>
              ) : null}
            </>
          ) : null}

          {isAssignedPoint ? (
            <button
              className={styles.cashHistoryButton}
              onClick={() => setHistoryOpen(true)}
              type="button"
            >
              <History size={17} aria-hidden="true" /> Historique des sessions
            </button>
          ) : null}
        </>
      )}

      <CashHistoryDialog
        history={sessionStatus?.history ?? []}
        onClose={() => setHistoryOpen(false)}
        open={historyOpen}
      />
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                         CASH HISTORY (MODAL AGENT)                         */
/* -------------------------------------------------------------------------- */

function CashHistoryDialog({
  history,
  open,
  onClose,
}: {
  history: CashSessionStatus["history"];
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useDialogSync(dialogRef, open);

  return (
    <dialog
      aria-labelledby="cash-history-title"
      className={styles.cashSessionDialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className={styles.cashSessionDialogContent}>
        <header className={styles.cashSessionDialogHeader}>
          <div>
            <h2 id="cash-history-title">Historique des sessions</h2>
            <span>Les relèves et leurs écarts, session par session.</span>
          </div>
          <button
            aria-label="Fermer l’historique"
            className={styles.cashSessionDialogClose}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <div className={styles.cashHistoryList}>
          {history.map((cashSession) => {
            const hasVariance =
              cashSession.variance !== null && cashSession.variance !== "0.00";
            return (
              <article className={styles.cashHistoryRow} key={cashSession.id}>
                <div>
                  <strong>{fullDateTime(cashSession.opened_at)}</strong>
                  <span>
                    {cashSession.point.name} · {cashSession.opened_by.full_name}
                    {cashSession.closed_by
                      ? ` → ${cashSession.closed_by.full_name}`
                      : ""}
                  </span>
                </div>
                <div className={styles.cashHistoryAmounts}>
                  {cashSession.counted_balance !== null ? (
                    <strong>
                      {formatAmount(cashSession.counted_balance, cashSession.currency)}
                    </strong>
                  ) : (
                    <strong>En cours</strong>
                  )}
                  <small data-tone={hasVariance ? "warn" : "ok"}>
                    {cashSession.variance === null
                      ? "Session active"
                      : hasVariance
                        ? `Écart ${formatAmount(cashSession.variance, cashSession.currency)}`
                        : "Aucun écart"}
                  </small>
                </div>
                {cashSession.adjustments.length ? (
                  <ul className={styles.cashHistoryAdjustments}>
                    {cashSession.adjustments.map((adjustment) => (
                      <li key={adjustment.id}>
                        <div>
                          <strong>
                            {adjustment.direction === "in"
                              ? "Entrée / approvisionnement"
                              : "Sortie"}{" "}
                            ·{" "}
                            {formatAmount(adjustment.amount, cashSession.currency)}
                          </strong>
                          <span>{adjustment.reason}</span>
                        </div>
                        <time dateTime={adjustment.created_at}>
                          {fullDateTime(adjustment.created_at)}
                        </time>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            );
          })}
          {!history.length ? (
            <p className={styles.opsEmpty}>Aucune session enregistrée pour ce point.</p>
          ) : null}
        </div>

        <footer className={styles.cashSessionDialogFooter}>
          <button className={styles.secondaryButton} onClick={onClose} type="button">
            Fermer
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                     ADMIN FINANCIAL REPORTS PANEL                          */
/* -------------------------------------------------------------------------- */

type ReportTab = "report" | "cash" | "audit";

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
  const today = isoDay(new Date());
  const [tab, setTab] = useState<ReportTab>("report");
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
  const alertCount = cashAlerts?.alerts.length ?? 0;

  const presets = [
    { id: "today", label: "Aujourd’hui", days: 0 },
    { id: "week", label: "7 jours", days: 6 },
    { id: "month", label: "30 jours", days: 29 },
  ];
  const activePreset = presets.find(
    (preset) => startDate === daysAgo(preset.days) && endDate === today,
  )?.id;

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

  function applyRange(nextStart: string, nextEnd: string) {
    if (nextStart > nextEnd) {
      onError("La date de début doit précéder ou égaler la date de fin.");
      return;
    }
    onError("");
    setAuditError("");
    setAuditOffset(0);
    setAppliedRange((current) => ({
      startDate: nextStart,
      endDate: nextEnd,
      pointId: pointFilter,
      agentId: agentFilter,
      requestId: current.requestId + 1,
    }));
  }

  function loadReport() {
    applyRange(startDate, endDate);
  }

  function applyPreset(days: number) {
    const nextStart = daysAgo(days);
    setStartDate(nextStart);
    setEndDate(today);
    applyRange(nextStart, today);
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

  const unavailable = !loading && !report;

  return (
    <div className={styles.reportStack}>
      {/* ---------- Filtres communs ---------- */}
      <section className={styles.panel}>
        <div className={styles.adminOperationsHeading}>
          <div className={styles.panelHeading}>
            <h2>Rapports</h2>
            <p>Dates interprétées en UTC.</p>
          </div>
          <button
            className={styles.secondaryButton}
            disabled={loading || csvLoading || filtersUnapplied || !report}
            onClick={() => void downloadCsv()}
            type="button"
          >
            <Download size={16} aria-hidden="true" />
            {csvLoading ? "Export…" : "Exporter CSV"}
          </button>
        </div>

        <div aria-label="Périodes rapides" className={styles.filterChips} role="group">
          {presets.map((preset) => (
            <button
              aria-pressed={activePreset === preset.id}
              className={styles.filterChip}
              data-active={activePreset === preset.id}
              key={preset.id}
              onClick={() => applyPreset(preset.days)}
              type="button"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form
          className={styles.reportFilters}
          onSubmit={(event) => {
            event.preventDefault();
            loadReport();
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
          <button
            className={filtersUnapplied ? styles.primaryButton : styles.secondaryButton}
            disabled={loading}
            type="submit"
          >
            <Search size={16} aria-hidden="true" /> Appliquer
          </button>
        </form>
        {filtersUnapplied ? (
          <p className={styles.dashboardNote}>
            Filtres modifiés : appliquez-les avant d’exporter.
          </p>
        ) : null}
      </section>

      {/* ---------- Onglets ---------- */}
      <div aria-label="Sections du rapport" className={styles.dialogTabs} role="tablist">
        <button
          aria-selected={tab === "report"}
          className={styles.dialogTab}
          onClick={() => setTab("report")}
          role="tab"
          type="button"
        >
          Opérations
        </button>
        <button
          aria-selected={tab === "cash"}
          className={styles.dialogTab}
          onClick={() => setTab("cash")}
          role="tab"
          type="button"
        >
          Caisses
          {alertCount > 0 ? <span className={styles.tabBadge}>{alertCount}</span> : null}
        </button>
        <button
          aria-selected={tab === "audit"}
          className={styles.dialogTab}
          onClick={() => setTab("audit")}
          role="tab"
          type="button"
        >
          Journal
        </button>
      </div>

      {/* ---------- Onglet : opérations ---------- */}
      {tab === "report" ? (
        <>
          <section aria-busy={loading} className={styles.panel} role="tabpanel">
            <div className={styles.panelHeading}>
              <h2>Dépôts, frais et statuts</h2>
              <p>Touchez un chiffre pour voir les transferts concernés.</p>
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
                          onClick={() => openDepositOperations(row, "all", "tous statuts")}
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
                          onClick={() => openDepositOperations(row, "cancelled", "annulées")}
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
                  {unavailable ? (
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

          <section aria-busy={loading} className={styles.panel}>
            <div className={styles.panelHeading}>
              <h2>Paiements confirmés</h2>
              <p>Espèces et Wave, par point de retrait et devise.</p>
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
                  {unavailable ? (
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
        </>
      ) : null}

      {/* ---------- Onglet : caisses ---------- */}
      {tab === "cash" ? (
        <>
          <section aria-busy={alertsLoading} className={styles.panel} role="tabpanel">
            <div className={styles.panelHeading}>
              <h2>Alertes de caisse</h2>
              <p>Écarts au-delà des seuils et sessions ouvertes trop longtemps.</p>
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
                      {alert.point.name} · {alert.point.city} · {alert.opened_by.full_name}
                    </span>
                    <small>Ouverte le {fullDateTime(alert.opened_at)}</small>
                  </div>
                  <strong
                    className={alert.type === "open_session" ? "" : styles.cashAlertAmount}
                  >
                    {alert.type === "open_session"
                      ? `seuil ${alert.threshold ?? "0"} h`
                      : formatAmount(alert.amount ?? "0", alert.currency)}
                  </strong>
                </article>
              ))}
              {cashAlerts && !cashAlerts.alerts.length ? (
                <p className={styles.cashAlertsClear}>
                  Aucune alerte avec les seuils actuels.
                </p>
              ) : null}
            </div>

            <details className={styles.softDisclosure}>
              <summary>Régler les seuils d’alerte</summary>
              <form
                className={styles.cashAlertSettings}
                onSubmit={(event) => void saveCashAlertSettings(event)}
              >
                <label>
                  Écart XOF (0 = tout écart)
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
                  Écart XAF (0 = tout écart)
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
                  className={styles.primaryButton}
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
                  {fullDateTime(cashAlerts.settings.updated_at)}
                </p>
              ) : null}
            </details>
          </section>

          <section aria-busy={loading} className={styles.panel}>
            <div className={styles.panelHeading}>
              <h2>Sessions de caisse</h2>
              <p>Ouvrez une session pour voir le rapprochement complet.</p>
            </div>
            <div className={styles.cashSessionRows}>
              {report?.cash_sessions.map((cashSession) => {
                const closed = Boolean(cashSession.closed_at);
                const hasVariance =
                  cashSession.variance !== null && cashSession.variance !== "0.00";
                return (
                  <button
                    className={styles.cashSessionRow}
                    key={cashSession.id}
                    onClick={() => setSelectedCashSession(cashSession)}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={styles.rowDot}
                      data-tone={closed ? "paid" : "pending"}
                    />
                    <span className={styles.rowMain}>
                      <strong>
                        {cashSession.point.name} · {cashSession.point.city}
                      </strong>
                      <small>
                        {cashSession.opened_by.full_name} ·{" "}
                        {shortDateTime(cashSession.opened_at)}
                      </small>
                    </span>
                    <span className={styles.rowAside}>
                      <strong>
                        {closed && cashSession.variance !== null
                          ? formatAmount(cashSession.variance, cashSession.currency)
                          : "En cours"}
                      </strong>
                      <small data-tone={closed ? (hasVariance ? "pending" : "paid") : undefined}>
                        {closed ? (hasVariance ? "Écart constaté" : "Aucun écart") : "Session active"}
                      </small>
                    </span>
                    <ChevronRight aria-hidden="true" className={styles.rowChevron} size={16} />
                  </button>
                );
              })}
              {loading && !report ? <p className={styles.opsEmpty}>Chargement des sessions…</p> : null}
              {report && !report.cash_sessions.length ? (
                <p className={styles.opsEmpty}>Aucune session de caisse sur cette période.</p>
              ) : null}
              {unavailable ? (
                <p className={styles.opsEmpty}>
                  Rapport indisponible. Vérifiez votre connexion puis réessayez.
                </p>
              ) : null}
            </div>

            <details className={styles.softDisclosure}>
              <summary>Anciennes clôtures quotidiennes</summary>
              <p className={styles.muted}>
                Clôtures enregistrées avant la mise en place des sessions par agent.
              </p>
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
                    {report && !report.cash_closings.length ? (
                      <tr>
                        <td colSpan={11}>Aucune clôture sur cette période.</td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </>
      ) : null}

      {/* ---------- Onglet : journal ---------- */}
      {tab === "audit" ? (
        <section className={styles.panel} role="tabpanel">
          <div className={styles.panelHeading}>
            <h2>Journal des actions sensibles</h2>
            <p>Qui a fait quoi, quand et pourquoi, sur la période du rapport.</p>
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
              Rechercher
            </button>
          </form>
          <p aria-live="polite" className={styles.adminOperationsRange}>
            {auditLoading ? "Actualisation…" : `${auditTotal} action(s) sur la période`}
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
                    {event.actor.full_name} · {event.entity_type} · {event.entity_id ?? "—"}
                  </span>
                  <details className={styles.auditEventDetails}>
                    <summary>Détails et motif</summary>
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
                <time dateTime={event.created_at}>{fullDateTime(event.created_at)}</time>
              </article>
            ))}
            {!auditLoading && !auditError && !auditEvents.length ? (
              <p className={styles.opsEmpty}>Aucune action sensible sur cette période.</p>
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
                {Math.floor(auditOffset / OPERATIONS_PAGE_SIZE) + 1} /{" "}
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
      ) : null}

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
  useDialogSync(dialogRef, cashSession !== null);

  return (
    <dialog
      aria-labelledby="admin-cash-session-title"
      className={styles.cashSessionDialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={dialogRef}
    >
      {cashSession ? (
        <div className={styles.cashSessionDialogContent}>
          <header className={styles.cashSessionDialogHeader}>
            <div>
              <p>Fiche de caisse · {cashSession.currency}</p>
              <h2 id="admin-cash-session-title">{cashSession.point.name}</h2>
              <span>
                {cashSession.point.city} · Session {cashSession.id.slice(0, 8)}
              </span>
            </div>
            <span
              className={cashSession.closed_at ? styles.statusInactive : styles.statusActive}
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
            <h3>Rapprochement</h3>
            <div className={styles.cashSessionDialogGrid}>
              <div>
                <span>Fonds à l’ouverture</span>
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
              <div>
                <span>Solde théorique</span>
                <strong>
                  {cashSession.theoretical_balance === null
                    ? "Session en cours"
                    : formatAmount(cashSession.theoretical_balance, cashSession.currency)}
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
            <h3>Équipe et horaires</h3>
            <div className={styles.cashSessionDialogGrid}>
              <div>
                <span>Ouverte par</span>
                <strong>{cashSession.opened_by.full_name}</strong>
                <small>{cashSession.opened_by.phone}</small>
              </div>
              <div>
                <span>Ouverture</span>
                <strong>{fullDateTime(cashSession.opened_at)}</strong>
              </div>
              <div>
                <span>Fermée par</span>
                <strong>{cashSession.closed_by?.full_name ?? "Session toujours active"}</strong>
              </div>
              <div>
                <span>Clôture</span>
                <strong>
                  {cashSession.closed_at ? fullDateTime(cashSession.closed_at) : "—"}
                </strong>
              </div>
            </div>
          </section>

          <section className={styles.cashSessionDialogSection}>
            <h3>Relève, approvisionnements et ajustements</h3>
            <div className={styles.cashSessionDialogGrid}>
              <div>
                <span>Clôture précédente</span>
                <strong>
                  {cashSession.opening_expected_balance === null
                    ? "Première session"
                    : formatAmount(cashSession.opening_expected_balance, cashSession.currency)}
                </strong>
              </div>
              <div>
                <span>Écart à la relève</span>
                <strong>{formatAmount(cashSession.opening_variance, cashSession.currency)}</strong>
              </div>
              <div>
                <span>Ajustements nets</span>
                <strong>
                  {cashSession.adjustment_total === null
                    ? "—"
                    : formatAmount(cashSession.adjustment_total, cashSession.currency)}
                </strong>
              </div>
            </div>
            {cashSession.adjustments.length ? (
              <ul className={styles.cashReportAdjustments}>
                {cashSession.adjustments.map((adjustment) => (
                  <li key={adjustment.id}>
                    <span>
                      {adjustment.direction === "in"
                        ? "Entrée / approvisionnement"
                        : "Sortie"}{" "}
                      · {formatAmount(adjustment.amount, cashSession.currency)} ·{" "}
                      {adjustment.reason}
                    </span>
                    <time dateTime={adjustment.created_at}>
                      {fullDateTime(adjustment.created_at)}
                    </time>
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
            <button className={styles.secondaryButton} onClick={onClose} type="button">
              Fermer
            </button>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}