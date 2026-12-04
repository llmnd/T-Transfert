"use client";

import {
  calculateWaveFeeCents,
  formatCents,
  parseScaledDecimal,
  type PayoutMethod,
  type TransferOperation,
} from "@/features/workspace/core";
import { FeedbackNotificationView } from "@/features/workspace/ui";
import { useFeedbackNotification } from "@/features/workspace/hooks";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import { type IScannerControls } from "@zxing/browser";
import styles from "@/features/workspace/styles";

/* -------------------------------------------------------------------------- */
/*                          PAYOUT CONFIRMATION FORM                          */
/* -------------------------------------------------------------------------- */

export function PayoutConfirmationForm({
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
    operation.source_country === "TD" &&
    operation.destination_country === "SN" &&
    operation.exchange_rate !== null;
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>("cash");
  const waveFeeCents = calculateWaveFeeCents(
    operation.amount_sent,
    operation.exchange_rate,
  );
  const currentReceiveCents = parseScaledDecimal(operation.amount_to_receive, 2);
  const waveReceiveCents =
    currentReceiveCents !== null && waveFeeCents !== null
      ? currentReceiveCents - waveFeeCents
      : null;
  const isWave = payoutMethod === "wave";
  const receiveCents = isWave ? waveReceiveCents : currentReceiveCents;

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
      <div className={styles.payoutAmount}>
        <small>Montant à remettre</small>
        <strong>
          {receiveCents === null
            ? "Calcul indisponible"
            : formatCents(receiveCents, operation.destination_currency)}
        </strong>
      </div>

      {waveAllowed ? (
        <div
          aria-label="Mode de remise"
          className={styles.methodChoices}
          role="radiogroup"
        >
          <button
            aria-checked={!isWave}
            className={styles.methodChoice}
            data-active={!isWave}
            onClick={() => setPayoutMethod("cash")}
            role="radio"
            type="button"
          >
            <strong>Espèces</strong>
            <span>Remise en main propre</span>
          </button>
          <button
            aria-checked={isWave}
            className={styles.methodChoice}
            data-active={isWave}
            onClick={() => setPayoutMethod("wave")}
            role="radio"
            type="button"
          >
            <strong>Wave</strong>
            <span>Supplément de 1 %</span>
          </button>
        </div>
      ) : null}

      {isWave ? (
        <>
          <p className={styles.payoutMethodHint}>
            Envoyez ce montant via Wave
            {waveFeeCents === null
              ? "."
              : `, supplément de ${formatCents(
                  waveFeeCents,
                  operation.destination_currency,
                )} déjà déduit.`}{" "}
            Saisissez ensuite la référence de la transaction.
          </p>
          <label className={styles.payoutMethodLabel}>
            Référence Wave
            <input
              autoComplete="off"
              maxLength={100}
              minLength={1}
              name="payout_reference"
              placeholder="Ex. T_8F2K9…"
              required
            />
          </label>
        </>
      ) : null}

      <label className={styles.checkboxLabel}>
        <input required type="checkbox" />
        <span>
          Identité vérifiée et {isWave ? "envoi Wave effectué" : "espèces remises"}
        </span>
      </label>

      <button className={styles.primaryButton} disabled={submitting} type="submit">
        <Check size={17} /> {submitting ? "Enregistrement…" : "Confirmer le retrait"}
      </button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/*                                QR SCANNER                                  */
/* -------------------------------------------------------------------------- */

export function AgentQrScanner({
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
  const [manualOpen, setManualOpen] = useState(false);
  const [manualReference, setManualReference] = useState("");
  const { notification, dismiss } = useFeedbackNotification(cameraError, "");

  useEffect(() => {
    onCloseRef.current = onClose;
    onScanRef.current = onScan;
  }, [onClose, onScan]);

  const closeScanner = useCallback(() => {
    setCameraError("");
    setManualOpen(false);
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
        return reader.decodeFromVideoDevice(
          undefined,
          video,
          (result, _error, controls) => {
            if (!result || !active) return;
            active = false;
            controls.stop();
            onScanRef.current(result.getText());
            closeScanner();
          },
        );
      })
      .then((controls) => {
        if (!controls) return;
        if (active) controlsRef.current = controls;
        else controls.stop();
      })
      .catch((error: unknown) => {
        if (!active) return;
        setManualOpen(true);
        setCameraError(
          error instanceof Error && error.name === "NotAllowedError"
            ? "Autorisez l’accès à la caméra, ou saisissez le numéro du reçu."
            : "La caméra est indisponible. Saisissez le numéro du reçu.",
        );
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
        <h2 id="agent-qr-title">Scanner le reçu</h2>
        <button
          aria-label="Fermer le scanner"
          className={styles.qrScannerClose}
          onClick={closeScanner}
          type="button"
        >
          <X size={20} />
        </button>
      </div>

      <div className={styles.qrScannerStage}>
        <video
          aria-label="Aperçu de la caméra pour scanner le QR"
          autoPlay
          className={styles.qrScannerVideo}
          muted
          playsInline
          ref={videoRef}
        />
        <span aria-hidden="true" className={styles.qrScannerFrame} />
      </div>

      <p className={styles.qrScannerHint}>
        Placez le QR dans le cadre. Vérifiez toujours la pièce d’identité.
      </p>

      {manualOpen ? (
        <form className={styles.qrManualForm} onSubmit={submitManualReference}>
          <label htmlFor="manual-receipt-reference">Numéro du reçu</label>
          <input
            autoComplete="off"
            autoFocus
            id="manual-receipt-reference"
            maxLength={100}
            onChange={(event) => setManualReference(event.target.value)}
            placeholder="TT-…"
            required
            value={manualReference}
          />
          <button className={styles.primaryButton} type="submit">
            Rechercher le reçu
          </button>
        </form>
      ) : (
        <button
          className={styles.qrManualToggle}
          onClick={() => setManualOpen(true)}
          type="button"
        >
          Saisir le numéro du reçu
        </button>
      )}
    </dialog>
  );
}