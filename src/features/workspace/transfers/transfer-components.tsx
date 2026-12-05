"use client";

import { countryName, ensureSuccess, formatAmount, getWhatsAppInviteUrl, operationEventLabel, operationStatus, type TransferOperation, type TransferReceipt } from "@/features/workspace/core";
import { FeedbackNotificationView } from "@/features/workspace/ui";
import { useFeedbackNotification } from "@/features/workspace/hooks";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronRight, Download, MessageCircle, Printer, QrCode, X } from "lucide-react";
import QRCode from "qrcode";
import { apiFetch } from "@/lib/api";
import { type Locale } from "@/lib/types";
import styles from "@/features/workspace/styles";

export function OperationList({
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

export function OperationDetails({ operation, clientView = false }: { operation: TransferOperation; clientView?: boolean }) {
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

export function TransferCompactSummary({
  actionLabel,
  operation,
}: {
  actionLabel: string;
  operation: TransferOperation;
}) {
  const statusClass =
    operation.status === "paid"
      ? styles.statusActive
      : operation.status === "awaiting_payout" ||
          operation.status === "cancelled_pending_refund"
        ? styles.statusBadge
        : styles.statusInactive;

  return (
    <summary className={styles.staffTransferSummary}>
      <span className={styles.staffTransferTopline}>
        <strong>{operation.receipt_number}</strong>
        <span className={statusClass}>{operationStatus(operation.status)}</span>
      </span>
      <span className={styles.staffTransferRoute}>
        {operation.source_point.city} <span aria-hidden="true">→</span>{" "}
        {operation.destination_point.city}
      </span>
      <span className={styles.staffTransferPeople}>
        {operation.sender_name} <span aria-hidden="true">→</span>{" "}
        {operation.recipient_name}
      </span>
      <span className={styles.staffTransferBottomline}>
        <span>
          <strong>
            {formatAmount(operation.amount_to_receive, operation.destination_currency)}
          </strong>
          <small>{new Date(operation.created_at).toLocaleString("fr-FR")}</small>
        </span>
        <span className={styles.staffTransferAction}>
          {actionLabel} <ChevronRight size={17} aria-hidden="true" />
        </span>
      </span>
    </summary>
  );
}

export function RecipientWhatsAppButton({
  operation,
  locale,
  receiptEndpoint,
}: {
  operation: TransferOperation;
  locale: Locale;
  receiptEndpoint?: string;
}) {
  const recipientPhone = operation.recipient_phone;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { notification, dismiss } = useFeedbackNotification(error, "");
  if (!recipientPhone) return null;
  const invitePhone = recipientPhone;

  async function shareInvite() {
    setError("");
    const inviteWindow = window.open("about:blank", "_blank");
    if (!inviteWindow) {
      setError("Autorisez les fenêtres contextuelles pour ouvrir WhatsApp.");
      return;
    }
    inviteWindow.opener = null;
    setLoading(true);
    try {
      let qrReference = operation.qr_reference;
      if (!qrReference && receiptEndpoint) {
        const response = await apiFetch(receiptEndpoint);
        await ensureSuccess(response, "Chargement du reçu impossible.");
        const receipt: TransferReceipt = await response.json();
        qrReference = receipt.qr_reference;
      }
      if (!qrReference) {
        throw new Error("Le lien sécurisé du transfert est indisponible.");
      }
      inviteWindow.location.href = getWhatsAppInviteUrl(
        operation.recipient_name,
        invitePhone,
        qrReference,
        locale,
      );
    } catch (shareError: unknown) {
      inviteWindow.close();
      setError(
        shareError instanceof Error
          ? shareError.message
          : "Impossible de préparer le partage WhatsApp.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <FeedbackNotificationView notification={notification} onDismiss={dismiss} />
      <button
        className={styles.secondaryButton}
        disabled={loading}
        onClick={() => void shareInvite()}
        type="button"
      >
        <MessageCircle size={17} />
        {loading
          ? "Préparation du partage…"
          : locale === "fr"
            ? "Inviter le bénéficiaire sur WhatsApp"
            : "Invite the recipient on WhatsApp"}
      </button>
    </>
  );
}

export function ReceiptDownloadButton({ endpoint, label }: { endpoint: string; label: string }) {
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

export function ThermalReceiptPreview({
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
