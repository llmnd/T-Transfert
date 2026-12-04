"use client";

import { calculateWaveFeeCents, formatCents, parseScaledDecimal, type PayoutMethod, type TransferOperation } from "@/features/workspace/core";
import { FeedbackNotificationView } from "@/features/workspace/ui";
import { useFeedbackNotification } from "@/features/workspace/hooks";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, X } from "lucide-react";
import { type IScannerControls } from "@zxing/browser";
import styles from "@/features/workspace/styles";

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
