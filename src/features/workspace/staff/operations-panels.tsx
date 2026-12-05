"use client";

import {
  agentStatusFilter,
  countryName,
  formatAmount,
  operationEventLabel,
  operationStatus,
  receiptActionLabel,
  type AdminOperationReportContext,
  type AdminOperationStatusFilter,
  type AdminTransferOperation,
  type AgentOperationStatusFilter,
  type PointSummary,
  type TransferOperation,
} from "@/features/workspace/core";
import {
  OperationDetails,
  ReceiptDownloadButton,
  TransferCompactSummary,
} from "@/features/workspace/transfers/transfer-components";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronRight, Search, X } from "lucide-react";
import styles from "@/features/workspace/styles";

/* -------------------------------------------------------------------------- */
/*                                  HELPERS                                   */
/* -------------------------------------------------------------------------- */

const AGENT_STATUS_CHIPS = [
  { value: "all", label: "Tous" },
  { value: "awaiting_payout", label: "En attente" },
  { value: "paid", label: "Payés" },
  { value: "cancelled", label: "Annulés" },
];

const ADMIN_STATUS_CHIPS = [
  { value: "all", label: "Tous" },
  { value: "awaiting_payout", label: "En attente" },
  { value: "paid", label: "Payés" },
  { value: "cancelled_pending_refund", label: "À rembourser" },
  { value: "cancelled_refunded", label: "Remboursés" },
  { value: "cancelled", label: "Annulés" },
];

function toAdminStatus(value: string): AdminOperationStatusFilter {
  const found = ADMIN_STATUS_CHIPS.find((chip) => chip.value === value);
  return (found ? found.value : "all") as AdminOperationStatusFilter;
}

function statusTone(status: string): "paid" | "pending" | "cancelled" {
  if (status === "paid") return "paid";
  if (status === "awaiting_payout") return "pending";
  return "cancelled";
}

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

const longDate = (value: string) => new Date(value).toLocaleString("fr-FR");

function FilterChips({
  label,
  options,
  value,
  disabled,
  onSelect,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  disabled?: boolean;
  onSelect: (value: string) => void;
}) {
  return (
    <div aria-label={label} className={styles.filterChips} role="group">
      {options.map((option) => (
        <button
          aria-pressed={option.value === value}
          className={styles.filterChip}
          data-active={option.value === value}
          disabled={disabled}
          key={option.value}
          onClick={() => onSelect(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Pagination({
  label,
  limit,
  loading,
  offset,
  total,
  onPageChange,
}: {
  label: string;
  limit: number;
  loading: boolean;
  offset: number;
  total: number;
  onPageChange: (offset: number) => void;
}) {
  if (total <= limit) return null;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <nav aria-label={label} className={styles.adminOperationsPagination}>
      <button
        className={styles.secondaryButton}
        disabled={loading || offset === 0}
        onClick={() => onPageChange(Math.max(0, offset - limit))}
        type="button"
      >
        Précédent
      </button>
      <span>
        {currentPage} / {pageCount}
      </span>
      <button
        className={styles.secondaryButton}
        disabled={loading || offset + limit >= total}
        onClick={() => onPageChange(offset + limit)}
        type="button"
      >
        Suivant
      </button>
    </nav>
  );
}

/* -------------------------------------------------------------------------- */
/*                            AGENT OPERATIONS PANEL                          */
/* -------------------------------------------------------------------------- */

export function AgentOperationsPanel({
  focusedOperationId,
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
  focusedOperationId: string | null;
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
  const rangeStart = total ? offset + 1 : 0;
  const rangeEnd = Math.min(total, offset + items.length);

  return (
    <section
      aria-busy={loading}
      className={`${styles.panel} ${styles.agentHistoryPanel}`}
    >
      <div className={styles.adminOperationsHeading}>
        <div className={styles.panelHeading}>
          <h2>{fixedStatus ? "Paiements confirmés" : "Opérations"}</h2>
          <p>
            {fixedStatus
              ? "Les transferts payés sur vos points de vente."
              : "Les transferts liés à vos points affectés."}
          </p>
        </div>
        <span className={styles.adminOperationsTotal}>{total.toLocaleString("fr-FR")}</span>
      </div>

      <form
        className={styles.opsToolbar}
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          onApplyFilters(
            String(values.get("search") ?? ""),
            fixedStatus ? statusFilter : agentStatusFilter(statusFilter),
          );
        }}
      >
        <label className={styles.searchField}>
          <Search aria-hidden="true" size={16} />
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
        <button className={styles.secondaryButton} disabled={loading} type="submit">
          Rechercher
        </button>
      </form>

      {!fixedStatus ? (
        <FilterChips
          disabled={loading}
          label="Filtrer par état"
          onSelect={(value) => {
            const next = agentStatusFilter(value);
            onStatusChange(next);
            onApplyFilters(search, next);
          }}
          options={AGENT_STATUS_CHIPS}
          value={statusFilter}
        />
      ) : null}

      <p aria-live="polite" className={styles.adminOperationsRange}>
        {loading
          ? "Actualisation…"
          : total
            ? `${rangeStart}–${rangeEnd} sur ${total}`
            : ""}
      </p>

      <div className={styles.adminOperationsList}>
        {items.map((operation) => (
          <details
            className={styles.staffTransferDisclosure}
            key={operation.id}
            open={operation.id === focusedOperationId}
          >
            <TransferCompactSummary
              actionLabel="Détails et reçu"
              operation={operation}
            />
            <div className={styles.staffTransferDisclosureBody}>
              <OperationDetails operation={operation} />
              <ReceiptDownloadButton
                endpoint={`/api/agent/operations/${encodeURIComponent(
                  operation.id,
                )}/receipt`}
                label={receiptActionLabel(operation.status)}
              />
              {operation.status === "cancelled_pending_refund" ? (
                <button
                  className={styles.primaryButton}
                  onClick={() => {
                    const amount = operation.refund_amount ?? operation.amount_sent;
                    if (
                      window.confirm(
                        `Confirmez-vous avoir remis physiquement ${formatAmount(
                          amount,
                          operation.source_currency,
                        )} à ${operation.sender_name} ?`,
                      )
                    ) {
                      onConfirmRefund(operation);
                    }
                  }}
                  type="button"
                >
                  Confirmer le remboursement de{" "}
                  {formatAmount(
                    operation.refund_amount ?? operation.amount_sent,
                    operation.source_currency,
                  )}
                </button>
              ) : null}
            </div>
          </details>
        ))}
        {!items.length ? (
          <p className={styles.opsEmpty}>
            {loading
              ? "Chargement des opérations…"
              : search.trim()
                ? "Aucune opération ne correspond à cette recherche."
                : fixedStatus
                  ? "Aucun paiement confirmé pour le moment."
                  : "Aucune opération pour vos points affectés."}
          </p>
        ) : null}
      </div>

      <Pagination
        label="Pagination des opérations"
        limit={limit}
        loading={loading}
        offset={offset}
        onPageChange={onPageChange}
        total={total}
      />
    </section>
  );
}

export type OperationSuccessConfirmation = {
  operation: TransferOperation;
  title: string;
  message: string;
};

export function OperationSuccessDialog({
  confirmation,
  onClose,
  onViewOperation,
}: {
  confirmation: OperationSuccessConfirmation | null;
  onClose: () => void;
  onViewOperation: (operation: TransferOperation) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmation && !dialog.open) dialog.showModal();
    if (!confirmation && dialog.open) dialog.close();
  }, [confirmation]);

  return (
    <dialog
      aria-labelledby="operation-success-title"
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
      {confirmation ? (
        <div className={styles.cashSessionDialogContent}>
          <header className={styles.cashSessionDialogHeader}>
            <div>
              <p>{confirmation.title}</p>
              <h2 id="operation-success-title">
                {confirmation.operation.receipt_number}
              </h2>
              <span>{confirmation.message}</span>
            </div>
            <button
              aria-label="Fermer la confirmation"
              className={styles.cashSessionDialogClose}
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </header>

          <div className={styles.cashSessionNotice} role="status">
            <span className={styles.cashNoticeIcon}>
              <CheckCircle2 aria-hidden="true" size={20} />
            </span>
            <div>
              <strong>Opération enregistrée</strong>
              <span>
                Consultez cette fiche pour vérifier les informations et éviter de
                ressaisir le transfert.
              </span>
            </div>
          </div>

          <OperationDetails operation={confirmation.operation} />

          <footer className={styles.cashSessionDialogFooter}>
            <button className={styles.secondaryButton} onClick={onClose} type="button">
              Fermer
            </button>
            <button
              className={styles.primaryButton}
              onClick={() => onViewOperation(confirmation.operation)}
              type="button"
            >
              Voir l’opération
            </button>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                       AGENT ASSIGNED POINTS PANEL                          */
/* -------------------------------------------------------------------------- */

export function AgentAssignedPointsPanel({
  points,
  loading,
}: {
  points: PointSummary[];
  loading: boolean;
}) {
  return (
    <section aria-busy={loading} className={styles.panel}>
      <div className={styles.panelHeading}>
        <h2>Mes points</h2>
        <p>Les points de vente affectés à votre compte.</p>
      </div>
      <div className={styles.list}>
        {points.map((point) => (
          <article className={styles.listRow} key={point.id}>
            <div>
              <strong>{point.name}</strong>
              <span>
                {point.city} · {countryName(point.country_code)}
              </span>
            </div>
            <span className={point.active ? styles.statusActive : styles.statusInactive}>
              {point.active ? "Actif" : "Inactif"}
            </span>
          </article>
        ))}
        {!points.length ? (
          <p className={styles.opsEmpty}>
            {loading
              ? "Chargement des points…"
              : "Aucun point ne vous est affecté pour le moment."}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                           ADMIN OPERATIONS PANEL                           */
/* -------------------------------------------------------------------------- */

export function AdminOperationsPanel({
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
  const rangeStart = total ? offset + 1 : 0;
  const rangeEnd = Math.min(total, offset + items.length);

  return (
    <section
      aria-busy={loading}
      className={`${styles.panel} ${styles.adminOperationsPanel}`}
    >
      <div className={styles.adminOperationsHeading}>
        <div className={styles.panelHeading}>
          <h2>Transferts</h2>
          <p>Ouvrez un transfert pour voir son détail et son historique.</p>
        </div>
        <span className={styles.adminOperationsTotal}>{total}</span>
      </div>

      <form
        className={styles.opsToolbar}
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
        <button className={styles.secondaryButton} disabled={loading} type="submit">
          Rechercher
        </button>
      </form>

      <FilterChips
        disabled={loading}
        label="Filtrer par statut"
        onSelect={(value) => {
          const next = toAdminStatus(value);
          onStatusChange(next);
          onApplyFilters(search, next);
        }}
        options={ADMIN_STATUS_CHIPS}
        value={statusFilter}
      />

      {reportContext ? (
        <div className={styles.reportContextBanner}>
          <span>
            Filtres du rapport : {reportContext.description ?? "période sélectionnée"}
          </span>
          <button onClick={onClearReportContext} type="button">
            Retirer
          </button>
        </div>
      ) : null}

      <p aria-live="polite" className={styles.adminOperationsRange}>
        {loading
          ? "Actualisation…"
          : total
            ? `${rangeStart}–${rangeEnd} sur ${total}`
            : ""}
      </p>

      {items.length ? (
        <div className={styles.adminOperationsList}>
          {items.map((operation) => (
            <AdminOperationCard
              key={operation.id}
              onCancel={onCancel}
              operation={operation}
            />
          ))}
        </div>
      ) : !loading ? (
        <p className={styles.opsEmpty}>Aucun transfert ne correspond à ces critères.</p>
      ) : null}

      <Pagination
        label="Pagination des transferts"
        limit={limit}
        loading={loading}
        offset={offset}
        onPageChange={onPageChange}
        total={total}
      />
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                            ADMIN OPERATION CARD                            */
/* -------------------------------------------------------------------------- */

type DetailTab = "summary" | "details" | "history";

const DETAIL_TABS: { id: DetailTab; label: string }[] = [
  { id: "summary", label: "Résumé" },
  { id: "details", label: "Détails" },
  { id: "history", label: "Historique" },
];

export function AdminOperationCard({
  operation,
  onCancel,
}: {
  operation: AdminTransferOperation;
  onCancel: (operationId: string, reason: string) => Promise<void>;
}) {
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [tab, setTab] = useState<DetailTab>("summary");
  const dialogRef = useRef<HTMLDialogElement>(null);

  const tone = statusTone(operation.status);
  const statusLabel = operationStatus(operation.status);

  const payoutMethod =
    operation.payout_method === "wave"
      ? "Wave"
      : operation.payout_method === "cash"
        ? "Espèces"
        : "Non effectué";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (detailsOpen && !dialog.open) dialog.showModal();
    if (!detailsOpen && dialog.open) dialog.close();
  }, [detailsOpen]);

  const titleId = `admin-transfer-title-${operation.id}`;

  return (
    <>
      <article className={styles.adminTransferRow}>
        <button
          aria-haspopup="dialog"
          className={styles.adminTransferOpen}
          onClick={() => {
            setTab("summary");
            setDetailsOpen(true);
          }}
          type="button"
        >
          <span aria-hidden="true" className={styles.rowDot} data-tone={tone} />
          <span className={styles.rowMain}>
            <strong>
              {operation.source_point.city} <span aria-hidden="true">→</span>{" "}
              {operation.destination_point.city}
            </strong>
            <small>
              {operation.sender_name} <span aria-hidden="true">→</span>{" "}
              {operation.recipient_name}
            </small>
          </span>
          <span className={styles.rowAside}>
            <strong>
              {formatAmount(operation.amount_sent, operation.source_currency)}
            </strong>
            <small data-tone={tone}>
              {statusLabel} · {shortDate(operation.created_at)}
            </small>
          </span>
          <ChevronRight
            aria-hidden="true"
            className={styles.rowChevron}
            size={16}
          />
        </button>
      </article>

      <dialog
        aria-labelledby={titleId}
        className={styles.adminTransferDialog}
        onCancel={(event) => {
          event.preventDefault();
          setDetailsOpen(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDetailsOpen(false);
        }}
        onClose={() => setDetailsOpen(false)}
        ref={dialogRef}
      >
        <div className={styles.adminTransferDialogContent}>
          <header className={styles.adminTransferDialogHeader}>
            <div>
              <h2 id={titleId}>{operation.receipt_number}</h2>
              <span className={styles.statusPill} data-tone={tone}>
                {statusLabel}
              </span>
            </div>
            <button
              aria-label="Fermer"
              className={styles.adminTransferDialogClose}
              onClick={() => setDetailsOpen(false)}
              type="button"
            >
              <X size={19} />
            </button>
          </header>

          <div aria-label="Sections du transfert" className={styles.dialogTabs} role="tablist">
            {DETAIL_TABS.map((item) => (
              <button
                aria-selected={tab === item.id}
                className={styles.dialogTab}
                key={item.id}
                onClick={() => setTab(item.id)}
                role="tab"
                type="button"
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === "summary" ? (
            <div className={styles.dialogPanel} role="tabpanel">
              <div className={styles.transferHero}>
                <div>
                  <small>Envoyé</small>
                  <strong>
                    {formatAmount(operation.amount_sent, operation.source_currency)}
                  </strong>
                  <span>{operation.source_point.city}</span>
                </div>
                <ArrowRight aria-hidden="true" size={20} />
                <div>
                  <small>À remettre</small>
                  <strong>
                    {formatAmount(
                      operation.amount_to_receive,
                      operation.destination_currency,
                    )}
                  </strong>
                  <span>{operation.destination_point.city}</span>
                </div>
              </div>

              <dl className={styles.factList}>
                <div>
                  <dt>Expéditeur</dt>
                  <dd>{operation.sender_name}</dd>
                </div>
                <div>
                  <dt>Bénéficiaire</dt>
                  <dd>{operation.recipient_name}</dd>
                </div>
                <div>
                  <dt>Créé le</dt>
                  <dd>{longDate(operation.created_at)}</dd>
                </div>
                {operation.status === "paid" ? (
                  <div>
                    <dt>Remise</dt>
                    <dd>{payoutMethod}</dd>
                  </div>
                ) : null}
              </dl>

              {operation.status === "cancelled_pending_refund" ? (
                <p className={styles.dialogNote}>
                  Remboursement de{" "}
                  {formatAmount(
                    operation.refund_amount ?? operation.amount_sent,
                    operation.source_currency,
                  )}{" "}
                  en attente de confirmation par un agent.
                </p>
              ) : null}

              <ReceiptDownloadButton
                endpoint={`/api/admin/operations/${encodeURIComponent(
                  operation.id,
                )}/receipt`}
                label={receiptActionLabel(operation.status)}
              />

              {operation.status === "awaiting_payout" ? (
                <details className={styles.dangerDisclosure}>
                  <summary>Annuler ce transfert</summary>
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
                      Motif de l’annulation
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
                      {cancelling ? "Annulation…" : "Annuler et rembourser le client"}
                    </button>
                  </form>
                </details>
              ) : null}
            </div>
          ) : null}

          {tab === "details" ? (
            <div className={styles.dialogPanel} role="tabpanel">
              <dl className={styles.factList}>
                <div>
                  <dt>Téléphone expéditeur</dt>
                  <dd>{operation.sender_phone ?? "Non renseigné"}</dd>
                </div>
                <div>
                  <dt>Téléphone bénéficiaire</dt>
                  <dd>{operation.recipient_phone ?? "Non renseigné"}</dd>
                </div>
                <div>
                  <dt>Point de départ</dt>
                  <dd>
                    {operation.source_point.name} · {operation.source_point.city}
                  </dd>
                </div>
                <div>
                  <dt>Point de retrait</dt>
                  <dd>
                    {operation.destination_point.name} ·{" "}
                    {operation.destination_point.city}
                  </dd>
                </div>
                <div>
                  <dt>Taux de change</dt>
                  <dd>
                    {operation.exchange_rate
                      ? `1 ${operation.source_currency} = ${operation.exchange_rate} ${operation.destination_currency}`
                      : "Non renseigné"}
                  </dd>
                </div>
                <div>
                  <dt>Mode de remise</dt>
                  <dd>{payoutMethod}</dd>
                </div>
                {operation.payout_reference ? (
                  <div>
                    <dt>Référence Wave</dt>
                    <dd>{operation.payout_reference}</dd>
                  </div>
                ) : null}
                {operation.payout_method === "wave" ? (
                  <div>
                    <dt>Supplément Wave</dt>
                    <dd>
                      {formatAmount(
                        operation.payout_fee_amount,
                        operation.destination_currency,
                      )}
                    </dd>
                  </div>
                ) : null}
                {operation.cancelled_at ? (
                  <div>
                    <dt>Annulé le</dt>
                    <dd>{longDate(operation.cancelled_at)}</dd>
                  </div>
                ) : null}
                {operation.cancellation_reason ? (
                  <div>
                    <dt>Motif d’annulation</dt>
                    <dd>{operation.cancellation_reason}</dd>
                  </div>
                ) : null}
                {operation.refund_amount ? (
                  <div>
                    <dt>Montant à rembourser</dt>
                    <dd>
                      {formatAmount(operation.refund_amount, operation.source_currency)}
                    </dd>
                  </div>
                ) : null}
                {operation.refunded_at ? (
                  <div>
                    <dt>Remboursé le</dt>
                    <dd>{longDate(operation.refunded_at)}</dd>
                  </div>
                ) : null}
              </dl>

              <h3 className={styles.dialogSubtitle}>Intervenants</h3>
              <dl className={styles.factList}>
                <div>
                  <dt>Dépôt enregistré par</dt>
                  <dd>
                    {operation.recorded_by.full_name}
                    <small>{operation.recorded_by.phone}</small>
                  </dd>
                </div>
                {operation.paid_by ? (
                  <div>
                    <dt>Retrait confirmé par</dt>
                    <dd>
                      {operation.paid_by.full_name}
                      <small>{operation.paid_by.phone}</small>
                    </dd>
                  </div>
                ) : null}
                {operation.cancelled_by ? (
                  <div>
                    <dt>Annulé par</dt>
                    <dd>
                      {operation.cancelled_by.full_name}
                      <small>{operation.cancelled_by.phone}</small>
                    </dd>
                  </div>
                ) : null}
                {operation.refunded_by ? (
                  <div>
                    <dt>Remboursement confirmé par</dt>
                    <dd>
                      {operation.refunded_by.full_name}
                      {operation.refunded_at ? (
                        <small>{longDate(operation.refunded_at)}</small>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <details className={styles.softDisclosure}>
                <summary>Décomposition des montants</summary>
                <OperationDetails operation={operation} />
              </details>
            </div>
          ) : null}

          {tab === "history" ? (
            <div className={styles.dialogPanel} role="tabpanel">
              {operation.events.length ? (
                <ol className={styles.timeline}>
                  {operation.events.map((event, index) => (
                    <li key={`${event.event_type}-${event.created_at}-${index}`}>
                      <strong>{operationEventLabel(event.event_type)}</strong>
                      <time dateTime={event.created_at}>{longDate(event.created_at)}</time>
                      <small>
                        {event.actor.full_name} · {event.actor.phone}
                      </small>
                      {event.reason ? <p>{event.reason}</p> : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={styles.opsEmpty}>
                  Aucun événement enregistré pour ce transfert.
                </p>
              )}
            </div>
          ) : null}
        </div>
      </dialog>
    </>
  );
}