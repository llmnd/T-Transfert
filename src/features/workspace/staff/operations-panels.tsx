"use client";

import { agentStatusFilter, countryName, formatAmount, operationEventLabel, operationStatus, receiptActionLabel, type AdminOperationReportContext, type AdminOperationStatusFilter, type AdminTransferOperation, type AgentOperationStatusFilter, type PointSummary, type TransferOperation } from "@/features/workspace/core";
import { OperationDetails, ReceiptDownloadButton } from "@/features/workspace/transfers/transfer-components";
import { useState } from "react";
import { Search } from "lucide-react";
import styles from "@/features/workspace/styles";

export function AgentOperationsPanel({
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

export function AdminOperationCard({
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
