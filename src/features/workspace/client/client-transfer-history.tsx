"use client";

import { OPERATIONS_PAGE_SIZE, countryName, ensureSuccess, formatAmount, operationEventLabel, operationStatus, type ClientOperationsResponse, type TransferOperation } from "@/features/workspace/core";
import { ReceiptDownloadButton } from "@/features/workspace/transfers/transfer-components";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Clock3, QrCode, Search, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import styles from "@/features/workspace/styles";

function historyStatusTone(status: TransferOperation["status"]) {
  if (status === "paid" || status === "cancelled_refunded") return styles.cxToneSuccess;
  if (status === "awaiting_payout" || status === "cancelled_pending_refund") return styles.cxToneWarning;
  return styles.cxToneDanger;
}

function historyGroupLabel(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return { key: "unknown", label: "Date inconnue" };

  const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const today = new Date();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dayDifference = Math.round((todayDay.getTime() - dateDay.getTime()) / 86_400_000);

  if (dayDifference === 0) return { key: date.toDateString(), label: "Aujourd’hui" };
  if (dayDifference === 1) return { key: date.toDateString(), label: "Hier" };

  return {
    key: date.toDateString(),
    label: date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
  };
}

function groupHistoryOperations(operations: TransferOperation[]) {
  const groups = new Map<string, { label: string; operations: TransferOperation[] }>();
  for (const operation of operations) {
    const { key, label } = historyGroupLabel(operation.created_at);
    const group = groups.get(key) ?? { label, operations: [] };
    group.operations.push(operation);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}

function timelineLabel(eventType: string) {
  if (eventType === "operation_cancelled") return "Transfert annulé";
  if (eventType === "refund_confirmed") return "Remboursement confirmé";
  return operationEventLabel(eventType);
}

export function ClientTransferHistory({
  onShowReceipt,
}: {
  onShowReceipt: (operation: TransferOperation) => void;
}) {
  const [historySearch, setHistorySearch] = useState("");
  const [appliedHistorySearch, setAppliedHistorySearch] = useState("");
  const [historyOperations, setHistoryOperations] = useState<TransferOperation[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [historyRetryVersion, setHistoryRetryVersion] = useState(0);
  const [selectedOperation, setSelectedOperation] = useState<TransferOperation | null>(null);
  const historyRequestId = useRef(0);
  const historyDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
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

    setHistoryLoading(true);
    setHistoryError("");
    void loadHistory();
    return () => {
      active = false;
    };
  }, [appliedHistorySearch, historyOffset, historyRetryVersion]);

  useEffect(() => {
    const dialog = historyDialogRef.current;
    if (selectedOperation && dialog && !dialog.open) dialog.showModal();
    if (!selectedOperation && dialog?.open) dialog.close();
  }, [selectedOperation]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextSearch = historySearch.trim();
    setHistoryLoading(true);
    setHistoryError("");
    setHistoryOffset(0);
    if (nextSearch === appliedHistorySearch && historyOffset === 0) {
      setHistoryRetryVersion((version) => version + 1);
    } else {
      setAppliedHistorySearch(nextSearch);
    }
  }

  function closeDetails() {
    if (historyDialogRef.current?.open) historyDialogRef.current.close();
    setSelectedOperation(null);
  }

  return (
    <section className={styles.cxPanel}>
      <div className={styles.cxPanelHead}>
        <div>
          <h1>Historique</h1>
          <p>Les transferts envoyés ou reçus avec votre numéro.</p>
        </div>
        <span className={styles.cxBadge}>{historyTotal} transfert(s)</span>
      </div>
      <form className={styles.cxSearch} onSubmit={applySearch}>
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
          <Search aria-hidden="true" size={16} /> Rechercher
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
        historyOperations.length ? (
          <div className={styles.cxhList}>
            {groupHistoryOperations(historyOperations).map((group) => (
              <section className={styles.cxhGroup} key={group.label}>
                <h3>{group.label}</h3>
                <div className={styles.cxhRows}>
                  {group.operations.map((operation) => {
                    const received = operation.direction === "received";
                    const amount = received
                      ? formatAmount(operation.amount_to_receive, operation.destination_currency)
                      : formatAmount(operation.amount_sent, operation.source_currency);
                    const person = operation.direction === "received"
                      ? `De ${operation.sender_name}`
                      : operation.direction === "sent"
                        ? `À ${operation.recipient_name}`
                        : `${operation.source_point.city} → ${operation.destination_point.city}`;
                    const createdAt = new Date(operation.created_at);

                    return (
                      <button
                        aria-haspopup="dialog"
                        aria-label={`Détails du transfert ${operation.receipt_number}`}
                        className={styles.cxhRow}
                        key={operation.id}
                        onClick={() => setSelectedOperation(operation)}
                        type="button"
                      >
                        <span className={`${styles.cxhIcon} ${received ? styles.cxhIconReceived : styles.cxhIconSent}`}>
                          {received ? <ArrowDownLeft aria-hidden="true" size={20} /> : <ArrowUpRight aria-hidden="true" size={20} />}
                        </span>
                        <span className={styles.cxhMain}>
                          <strong>{person}</strong>
                          <span className={styles.cxhMeta}>
                            <span className={`${styles.cxFlag} ${operation.source_country === "TD" ? styles.chadFlag : styles.senegalFlag}`} />
                            {operation.source_point.city}
                            <ArrowRight aria-hidden="true" size={12} />
                            <span className={`${styles.cxFlag} ${operation.destination_country === "TD" ? styles.chadFlag : styles.senegalFlag}`} />
                            {operation.destination_point.city}
                            <i aria-hidden="true">·</i>
                            <span>{Number.isNaN(createdAt.getTime()) ? "Date inconnue" : createdAt.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
                            <span className={`${styles.cxPill} ${historyStatusTone(operation.status)}`}>
                              {operationStatus(operation.status)}
                            </span>
                          </span>
                        </span>
                        <span className={styles.cxhSide}>
                          <strong className={received ? styles.cxhAmountIn : ""}>
                            {received ? "+" : "−"}{amount}
                          </strong>
                          <small>{operation.receipt_number}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={styles.cxhEmpty}>
            <span className={styles.cxEmptyIcon}><Clock3 aria-hidden="true" size={24} /></span>
            <strong>{appliedHistorySearch ? "Aucun transfert trouvé" : "Votre historique est vide"}</strong>
            <p>
              {appliedHistorySearch
                ? "Essayez une autre référence, un autre nom ou un autre numéro."
                : "Vos transferts envoyés et reçus apparaîtront ici."}
            </p>
          </div>
        )
      ) : null}
      <dialog
        aria-label="Détails du transfert"
        className={styles.cxmDialog}
        onClose={() => setSelectedOperation(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDetails();
        }}
        ref={historyDialogRef}
      >
        {selectedOperation ? (
          <>
            <div className={styles.cxmHero}>
              <div className={styles.cxmHeroTop}>
                <span className={`${styles.cxPill} ${historyStatusTone(selectedOperation.status)}`}>
                  {operationStatus(selectedOperation.status)}
                </span>
                <button
                  aria-label="Fermer les détails"
                  className={styles.cxmClose}
                  onClick={closeDetails}
                  type="button"
                >
                  <X aria-hidden="true" size={19} />
                </button>
              </div>
              <div className={styles.cxmRoute}>
                <div className={styles.cxmPlace}>
                  <span className={`${styles.cxFlag} ${styles.cxFlagLarge} ${selectedOperation.source_country === "TD" ? styles.chadFlag : styles.senegalFlag}`} />
                  <strong>{selectedOperation.source_point.city}</strong>
                  <small>{countryName(selectedOperation.source_country)}</small>
                </div>
                <span aria-hidden="true" className={styles.cxmRouteLine}><ArrowRight size={17} /></span>
                <div className={`${styles.cxmPlace} ${styles.cxmPlaceEnd}`}>
                  <span className={`${styles.cxFlag} ${styles.cxFlagLarge} ${selectedOperation.destination_country === "TD" ? styles.chadFlag : styles.senegalFlag}`} />
                  <strong>{selectedOperation.destination_point.city}</strong>
                  <small>{countryName(selectedOperation.destination_country)}</small>
                </div>
              </div>
              <p className={styles.cxmHeroLabel}>
                {selectedOperation.direction === "received"
                  ? selectedOperation.status === "paid" ? "Montant reçu" : "Montant à recevoir"
                  : "Montant envoyé"}
              </p>
              <p className={styles.cxmHeroAmount}>
                {formatAmount(
                  selectedOperation.direction === "received" ? selectedOperation.amount_to_receive : selectedOperation.amount_sent,
                  selectedOperation.direction === "received" ? selectedOperation.destination_currency : selectedOperation.source_currency,
                )}
              </p>
              <p className={styles.cxmHeroNote}>Référence {selectedOperation.receipt_number}</p>
            </div>
            <div className={styles.cxmBody}>
              <section className={styles.cxmSection}>
                <h3>Détails du transfert</h3>
                <dl className={styles.cxmRows}>
                  <div>
                    <dt>Expéditeur</dt>
                    <dd>{selectedOperation.sender_name}</dd>
                  </div>
                  <div>
                    <dt>Bénéficiaire</dt>
                    <dd>{selectedOperation.recipient_name}</dd>
                  </div>
                  <div>
                    <dt>Montant envoyé <small>{selectedOperation.source_currency}</small></dt>
                    <dd>{formatAmount(selectedOperation.amount_sent, selectedOperation.source_currency)}</dd>
                  </div>
                  <div>
                    <dt>Frais de transfert <small>{selectedOperation.fee_percent} %</small></dt>
                    <dd>{formatAmount(selectedOperation.fee_amount, selectedOperation.source_currency)}</dd>
                  </div>
                  {selectedOperation.exchange_rate ? (
                    <div>
                      <dt>Taux de change</dt>
                      <dd>{selectedOperation.exchange_rate}</dd>
                    </div>
                  ) : null}
                  <div className={styles.cxmRowTotal}>
                    <dt>Montant à remettre <small>{selectedOperation.destination_currency}</small></dt>
                    <dd>{formatAmount(selectedOperation.amount_to_receive, selectedOperation.destination_currency)}</dd>
                  </div>
                </dl>
                <p className={styles.cxmNote}>
                  {selectedOperation.sender_pays_fee
                    ? "Les frais ont été réglés par l’expéditeur au dépôt."
                    : "Les frais sont déduits du montant à destination."}
                </p>
              </section>
              <section className={styles.cxmSection}>
                <h3>Points de transfert</h3>
                <div className={styles.cxmTiles}>
                  <div>
                    <small>Point d’envoi</small>
                    <strong>{selectedOperation.source_point.name}</strong>
                    <span>{selectedOperation.source_point.city} · {countryName(selectedOperation.source_country)}</span>
                  </div>
                  <div>
                    <small>Point de retrait</small>
                    <strong>{selectedOperation.destination_point.name}</strong>
                    <span>{selectedOperation.destination_point.city} · {countryName(selectedOperation.destination_country)}</span>
                  </div>
                  {selectedOperation.payout_method ? (
                    <div className={styles.cxmTileWide}>
                      <small>Mode de retrait</small>
                      <strong>{selectedOperation.payout_method === "wave" ? "Wave" : "Espèces"}</strong>
                      {selectedOperation.payout_reference ? <span>Référence : {selectedOperation.payout_reference}</span> : null}
                      {selectedOperation.payout_fee_amount !== "0.00" ? (
                        <span>Supplément : {formatAmount(selectedOperation.payout_fee_amount, selectedOperation.destination_currency)}</span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </section>
              <section className={styles.cxmSection}>
                <h3>Suivi</h3>
                <ol aria-label="Suivi du transfert" className={styles.cxmTimeline}>
                  {selectedOperation.timeline?.length ? (
                    selectedOperation.timeline.map((event) => (
                      <li key={`${event.event_type}-${event.created_at}`}>
                        <strong>{timelineLabel(event.event_type)}</strong>
                        <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("fr-FR")}</time>
                      </li>
                    ))
                  ) : (
                    <li>
                      <strong>Transfert enregistré</strong>
                      <time dateTime={selectedOperation.created_at}>
                        {new Date(selectedOperation.created_at).toLocaleString("fr-FR")}
                      </time>
                    </li>
                  )}
                </ol>
                <p className={styles.cxmReference}>Référence : {selectedOperation.receipt_number}</p>
              </section>
              <div className={styles.cxmActions}>
                {selectedOperation.status === "awaiting_payout" && selectedOperation.direction !== "sent" ? (
                  <button
                    className={styles.cxSoftButton}
                    onClick={() => {
                      const operation = selectedOperation;
                      closeDetails();
                      onShowReceipt(operation);
                    }}
                    type="button"
                  >
                    <QrCode aria-hidden="true" size={16} /> Voir le QR du reçu
                  </button>
                ) : null}
                <ReceiptDownloadButton
                  endpoint={`/api/client/transfers/${encodeURIComponent(selectedOperation.id)}/receipt`}
                  label="Télécharger le reçu"
                />
              </div>
            </div>
          </>
        ) : null}
      </dialog>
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
  );
}
