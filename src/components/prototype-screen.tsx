"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Gift,
  Grid2X2,
  LockKeyhole,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Vault,
  UserRound,
  X,
} from "lucide-react";
import { BrandMark, ChadFlag } from "@/components/brand-logo";
import { getCopy } from "@/lib/i18n";
import type {
  CountryCode,
  DemoActor,
  Locale,
  OperationRecord,
  PointOfSale,
  ScreenId,
  TransferRecord,
} from "@/lib/types";
import { countryName, currencyFor, demoClientAccount, feeRateFor } from "@/lib/operations";
import styles from "@/styles/prototype.module.css";

interface PrototypeScreenProps {
  screen: ScreenId;
  locale: Locale;
  transfers: TransferRecord[];
  onTransfersChange: (transfers: TransferRecord[]) => void;
  operations: OperationRecord[];
  onOperationsChange: (operations: OperationRecord[]) => void;
  pointsOfSale: PointOfSale[];
  onPointsOfSaleChange: (points: PointOfSale[]) => void;
  activeActor: DemoActor;
  activeAgentName: string;
  activeCountry: CountryCode;
  activePointId: string;
  onNavigate: (screen: ScreenId) => void;
  simulatedState?: string;
}

const money = (amount: number, currency = "XAF", locale = "fr-FR") =>
  new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
export function PrototypeScreen({
  screen,
  locale,
  transfers,
  onTransfersChange,
  operations,
  onOperationsChange,
  pointsOfSale,
  onPointsOfSaleChange,
  activeActor,
  activeAgentName,
  activeCountry,
  activePointId,
  onNavigate,
  simulatedState = "normal",
}: PrototypeScreenProps) {
  const copy = getCopy(locale);
  const [sendStep, setSendStep] = useState<"amount" | "recipient" | "review" | "done">("amount");
  const [amount, setAmount] = useState("200000");
  const [recipient, setRecipient] = useState("Amina Mahamat");
  const [sendError, setSendError] = useState("");
  const [latestTransferId, setLatestTransferId] = useState("");
  const [selectedReceipt, setSelectedReceipt] = useState<TransferRecord | null>(null);
  const [otpStep, setOtpStep] = useState(0);
  const [otp, setOtp] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportDeskNotice, setSupportDeskNotice] = useState("");
  const [complianceStatus, setComplianceStatus] = useState("");
  const [disputeCreated, setDisputeCreated] = useState(false);
  const [securityNotice, setSecurityNotice] = useState("");
  const [balanceHidden, setBalanceHidden] = useState(true);
  const [showQrCode, setShowQrCode] = useState(false);
  const [clientQrDataUrl, setClientQrDataUrl] = useState("");
  const [clientQrError, setClientQrError] = useState("");
  const [selectedOperation, setSelectedOperation] = useState<OperationRecord | null>(null);
  const [agentPanel, setAgentPanel] = useState<"deposit" | "payout">("deposit");
  const [senderName, setSenderName] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [operationAmount, setOperationAmount] = useState("");
  const [destinationPointId, setDestinationPointId] = useState("");
  const [operationError, setOperationError] = useState("");
  const [payoutIdentityConfirmed, setPayoutIdentityConfirmed] = useState(false);
  const [payoutAccountCode, setPayoutAccountCode] = useState("");
  const [verifiedPayoutAccount, setVerifiedPayoutAccount] = useState(false);
  const [payoutAccountError, setPayoutAccountError] = useState("");
  const [adminPanel, setAdminPanel] = useState<"dashboard" | "points">("dashboard");
  const [dateRange, setDateRange] = useState<"today" | "week" | "month" | "custom">("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [newPointName, setNewPointName] = useState("");
  const [newPointCity, setNewPointCity] = useState("");
  const [newPointCountry, setNewPointCountry] = useState<CountryCode>("SN");
  const [pointError, setPointError] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState("");
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationError, setCancellationError] = useState("");

  const activePoint = pointsOfSale.find((point) => point.id === activePointId);
  const destinationPoints = pointsOfSale.filter((point) => point.active && point.country !== activeCountry);
  const awaitingPayouts = operations.filter((operation) =>
    operation.status === "awaiting_payout" && operation.destinationPointId === activePointId,
  );
  const accountPayouts = verifiedPayoutAccount
    ? awaitingPayouts.filter((operation) => normalizeName(operation.recipientName) === normalizeName(demoClientAccount.name))
    : awaitingPayouts;
  const selectedPayout = accountPayouts.find((operation) => operation.id === selectedOperation?.id) ?? accountPayouts[0];
  const clientPendingOperations = operations.filter((operation) =>
    operation.status === "awaiting_payout"
    && operation.destinationCountry === activeCountry
    && normalizeName(operation.recipientName) === normalizeName(activeActor === "client" ? demoClientAccount.name : ""),
  );
  const clientBalance = clientPendingOperations.reduce((sum, operation) => sum + operation.amountToReceive, 0);
  const feeRate = feeRateFor(activeCountry);
  const numericOperationAmount = Number(operationAmount);
  const operationFee = Math.round(numericOperationAmount * feeRate);
  const amountToReceive = numericOperationAmount - operationFee;
  const countryCurrency = currencyFor(activeCountry);
  const filteredOperations = useMemo(
    () => operations.filter((operation) => isWithinDateRange(operation.createdAt, dateRange, customStart, customEnd)),
    [customEnd, customStart, dateRange, operations],
  );
  const operationTotals = useMemo(() => {
    const activeOperations = filteredOperations.filter((operation) => operation.status !== "cancelled");
    return {
      volumeXof: activeOperations.filter((operation) => operation.sourceCurrency === "XOF").reduce((sum, operation) => sum + operation.amountSent, 0),
      volumeXaf: activeOperations.filter((operation) => operation.sourceCurrency === "XAF").reduce((sum, operation) => sum + operation.amountSent, 0),
      fromSenegal: activeOperations.filter((operation) => operation.sourceCountry === "SN").reduce((sum, operation) => sum + operation.amountSent, 0),
      fromChad: activeOperations.filter((operation) => operation.sourceCountry === "TD").reduce((sum, operation) => sum + operation.amountSent, 0),
      feesXof: activeOperations.filter((operation) => operation.sourceCurrency === "XOF").reduce((sum, operation) => sum + operation.feeAmount, 0),
      feesXaf: activeOperations.filter((operation) => operation.sourceCurrency === "XAF").reduce((sum, operation) => sum + operation.feeAmount, 0),
      count: activeOperations.length,
      paid: filteredOperations.filter((operation) => operation.status === "paid").length,
      waiting: filteredOperations.filter((operation) => operation.status === "awaiting_payout").length,
      cancelled: filteredOperations.filter((operation) => operation.status === "cancelled").length,
    };
  }, [filteredOperations]);

  useEffect(() => {
    if (screen !== "receipt" || !selectedOperation) return;
    let active = true;
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(
      JSON.stringify({ type: "T-TRANSFERT-DEMO", reference: selectedOperation.receiptNumber }),
      { width: 176, margin: 1, errorCorrectionLevel: "M" },
    )).then((dataUrl) => {
      if (active) {
        setQrDataUrl(dataUrl);
        setQrError("");
      }
    }).catch((error: unknown) => {
      if (active) {
        setQrError(error instanceof Error ? `Génération du QR impossible : ${error.message}` : "Génération du QR impossible.");
        setQrDataUrl("");
      }
    });
    return () => { active = false; };
  }, [screen, selectedOperation]);

  useEffect(() => {
    if (screen !== "home" || activeActor !== "client") return;
    let active = true;
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(
      demoClientAccount.code,
      { width: 180, margin: 1, errorCorrectionLevel: "M" },
    )).then((dataUrl) => {
      if (active) {
        setClientQrDataUrl(dataUrl);
        setClientQrError("");
      }
    }).catch((error: unknown) => {
      if (active) {
        setClientQrError(error instanceof Error ? `Génération du QR impossible : ${error.message}` : "Génération du QR impossible.");
        setClientQrDataUrl("");
      }
    });
    return () => { active = false; };
  }, [screen, activeActor]);

  function recordDeposit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const destinationPoint = destinationPoints.find((point) => point.id === destinationPointId);
    if (!activePoint || !activePoint.active) {
      setOperationError("Le point de vente actif est introuvable ou désactivé.");
      return;
    }
    if (!destinationPoint || !senderName.trim() || !recipientName.trim() || numericOperationAmount <= 0 || !Number.isSafeInteger(numericOperationAmount)) {
      setOperationError("Renseignez les noms, le point de retrait et un montant entier supérieur à zéro.");
      return;
    }
    if (amountToReceive <= 0) {
      setOperationError("Le montant ne couvre pas les frais de transfert.");
      return;
    }
    const now = new Date();
    const id = `OP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const operation: OperationRecord = {
      id,
      receiptNumber: `TT-${now.getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      senderName: senderName.trim(),
      senderPhone: senderPhone.trim(),
      recipientName: recipientName.trim(),
      recipientPhone: recipientPhone.trim(),
      sourceCountry: activeCountry,
      destinationCountry: destinationPoint.country,
      sourceCurrency: countryCurrency,
      destinationCurrency: currencyFor(destinationPoint.country),
      amountSent: numericOperationAmount,
      feeRate,
      feeAmount: operationFee,
      amountToReceive,
      sourcePointId: activePoint.id,
      sourcePointName: `${activePoint.name}, ${activePoint.city}`,
      destinationPointId: destinationPoint.id,
      destinationPointName: `${destinationPoint.name}, ${destinationPoint.city}`,
      recordedBy: activeAgentName,
      paidBy: null,
      status: "awaiting_payout",
      createdAt: now.toISOString(),
      paidAt: null,
    };
    onOperationsChange([operation, ...operations]);
    setSelectedOperation(operation);
    setOperationError("");
    setSenderName("");
    setSenderPhone("");
    setRecipientName("");
    setRecipientPhone("");
    setOperationAmount("");
    onNavigate("receipt");
  }

  function confirmPayout() {
    if (!selectedPayout || !payoutIdentityConfirmed) return;
    const paidAt = new Date().toISOString();
    const updated = operations.map((operation) => operation.id === selectedPayout.id
      ? { ...operation, status: "paid" as const, paidBy: activeAgentName, paidAt }
      : operation);
    onOperationsChange(updated);
    setSelectedOperation({ ...selectedPayout, status: "paid", paidBy: activeAgentName, paidAt });
    setPayoutIdentityConfirmed(false);
    onNavigate("receipt");
  }

  function verifyPayoutAccount() {
    if (payoutAccountCode.trim() !== demoClientAccount.code) {
      setVerifiedPayoutAccount(false);
      setPayoutAccountError("Code inconnu. Vérifiez le code affiché avec le QR du bénéficiaire.");
      return;
    }
    setVerifiedPayoutAccount(true);
    setPayoutAccountError("");
    setSelectedOperation(null);
    setPayoutIdentityConfirmed(false);
  }

  function cancelOperation() {
    if (activeActor !== "admin" || selectedOperation?.status !== "awaiting_payout") return;
    const reason = cancellationReason.trim();
    if (reason.length < 5) {
      setCancellationError("Indiquez un motif d’au moins 5 caractères.");
      return;
    }
    const cancelledAt = new Date().toISOString();
    const cancelledOperation: OperationRecord = {
      ...selectedOperation,
      status: "cancelled",
      cancellationReason: reason,
      cancelledBy: activeAgentName,
      cancelledAt,
    };
    onOperationsChange(operations.map((operation) =>
      operation.id === selectedOperation.id ? cancelledOperation : operation,
    ));
    setSelectedOperation(cancelledOperation);
    setCancellationReason("");
    setCancellationError("");
  }

  function createPointOfSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newPointName.trim() || !newPointCity.trim()) {
      setPointError("Renseignez le nom et la ville du point de vente.");
      return;
    }
    const point: PointOfSale = {
      id: `${newPointCountry.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`,
      name: newPointName.trim(),
      city: newPointCity.trim(),
      country: newPointCountry,
      active: true,
      agents: [],
    };
    onPointsOfSaleChange([...pointsOfSale, point]);
    setNewPointName("");
    setNewPointCity("");
    setPointError("");
  }

  function updatePoint(pointId: string, patch: Partial<PointOfSale>) {
    onPointsOfSaleChange(pointsOfSale.map((point) => point.id === pointId ? { ...point, ...patch } : point));
  }

  const numericAmount = Number(amount);
  const serviceFee = numericAmount > 0 ? Math.round(numericAmount * feeRateFor(activeCountry)) : 0;
  const totalFees = serviceFee;
  const receive = numericAmount > 0 ? numericAmount - serviceFee : 0;
  const localeTag = locale === "fr" ? "fr-FR" : "en-GB";

  const visibleTransfers = useMemo(
    () => simulatedState === "empty" ? [] : transfers,
    [simulatedState, transfers],
  );

  function createTransfer() {
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      setSendError("Saisissez un montant entier supérieur à zéro.");
      return;
    }
    const now = new Date();
    const id = `TT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const record: TransferRecord = {
      id,
      recipient,
      country: "Tchad",
      sendAmount: numericAmount,
      sendCurrency: "XAF",
      receiveAmount: numericAmount,
      currency: "XAF",
      status: "processing",
      date: now.toISOString(),
      receiptNumber: `TT-${now.getFullYear()}-${id.slice(-6)}`,
    };
    onTransfersChange([record, ...transfers]);
    setLatestTransferId(id);
    setSendStep("done");
    setSendError("");
  }

  function updateTransferStatus(id: string, status: TransferRecord["status"]) {
    onTransfersChange(transfers.map((transfer) =>
      transfer.id === id ? { ...transfer, status } : transfer,
    ));
  }

  if (screen === "tariffs") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="T TRANSFERT · SÉNÉGAL ↔ TCHAD" title="Les frais de transfert." description="Le taux dépend du pays depuis lequel l’agent enregistre le dépôt." />
        <section className={styles.tariffPanel}>
          <div className={styles.tariffTableWrap}>
            <table className={styles.tariffTable}>
              <thead><tr><th>Sens du transfert</th><th>Frais</th><th>Exemple sur 100 000 FCFA</th></tr></thead>
              <tbody>
                <tr><td>Sénégal → Tchad</td><td>2 %</td><td>2 000 FCFA</td></tr>
                <tr><td>Tchad → Sénégal</td><td>7 %</td><td>7 000 FCFA</td></tr>
              </tbody>
            </table>
          </div>
          <p className={styles.tariffNote}>Aucun frais Wave n’est prévu dans ces règles. Le taux de conversion entre XOF et XAF doit être confirmé avant une mise en service réelle.</p>
        </section>
      </div>
    );
  }

  if (screen === "send") {
    const selectedTransfer = transfers.find((transfer) => transfer.id === latestTransferId);
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="TCHAD · FCFA" title="Envoyer de l’argent." description="Vos frais sont calculés en FCFA, selon la grille T Transfert." />
        <div className={styles.transferLayout}>
          <section className={styles.transferCard}>
            <div className={styles.stepLine}>
              {["Montant", "Bénéficiaire", "Confirmation"].map((step, index) => {
                const current = ["amount", "recipient", "review", "done"].indexOf(sendStep);
                return <div className={index <= Math.min(current, 2) ? styles.stepActive : ""} key={step}><span>{index < current ? <Check size={13} /> : `0${index + 1}`}</span>{step}</div>;
              })}
            </div>
            {sendStep === "amount" ? (
              <>
                <span className={styles.fieldLabel}>{copy.from}</span>
                <div className={styles.amountInput}><input aria-label="Montant en FCFA" type="number" min="5000" max="10000000" step="5000" value={amount} onChange={(event) => { setAmount(event.target.value); setSendError(""); }} /><span>FCFA</span></div>
                <div className={styles.corridor}><span className={styles.flag}>🇹🇩</span><div><small>DEPUIS</small><strong>Tchad · FCFA</strong></div><ArrowRight size={17} /><span className={styles.flag}>🇹🇩</span><div><small>VERS</small><strong>Tchad · FCFA</strong></div></div>
                {sendError ? <p className={styles.fieldError} role="alert">{sendError}</p> : null}
                <p className={styles.tariffHint}>Montants disponibles selon la grille officielle.</p>
                <button className={styles.primaryButton} type="button" onClick={() => {
                  if (Number.isSafeInteger(numericAmount) && numericAmount > 0) setSendStep("recipient");
                  else setSendError("Saisissez un montant entier supérieur à zéro.");
                }}>{copy.next}<ArrowRight size={17} /></button>
              </>
            ) : null}
            {sendStep === "recipient" ? (
              <>
                <span className={styles.fieldLabel}>À QUI ENVOYEZ-VOUS DE L’ARGENT ?</span>
                <div className={styles.recipientList}>
                  {["Amina Mahamat", "Moussa Saleh", "Ajouter un bénéficiaire"].map((name, index) => (
                    <button className={recipient === name ? styles.recipientSelected : styles.recipientOption} key={name} type="button" onClick={() => index < 2 ? setRecipient(name) : setRecipient("Nouveau bénéficiaire")}>
                      <span className={styles.avatar}>{index === 2 ? <Plus size={18} /> : name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span>
                      <span><strong>{name}</strong><small>{index === 2 ? "Enregistrer un nouveau contact" : "Tchad · Retrait Wave ou espèces"}</small></span>
                      {recipient === name ? <Check size={17} /> : <ChevronRight size={17} />}
                    </button>
                  ))}
                </div>
                <div className={styles.buttonRow}><button className={styles.textButton} type="button" onClick={() => setSendStep("amount")}>Retour</button><button className={styles.primaryButton} type="button" onClick={() => setSendStep("review")}>Continuer <ArrowRight size={17} /></button></div>
              </>
            ) : null}
            {sendStep === "review" ? (
              <>
                <span className={styles.fieldLabel}>VÉRIFIEZ VOTRE TRANSFERT</span>
                <div className={styles.reviewSummary}>
                  <SummaryRow label="Bénéficiaire" value={recipient} />
                  <SummaryRow label="Montant envoyé" value={money(numericAmount, "XAF", localeTag)} />
                  <SummaryRow label={`Frais de transfert · ${(feeRateFor(activeCountry) * 100).toFixed(0)} %`} value={money(serviceFee, "XAF", localeTag)} />
                  <SummaryRow label="Le bénéficiaire reçoit" value={money(receive, "XAF", localeTag)} prominent />
                  <SummaryRow label="Total à régler" value={money(numericAmount + totalFees, "XAF", localeTag)} />
                </div>
                <p className={styles.securityHint}><ShieldCheck size={16} /> Vos données sont protégées. Devis valable 10 minutes.</p>
                <div className={styles.buttonRow}><button className={styles.textButton} type="button" onClick={() => setSendStep("recipient")}>Modifier</button><button className={styles.primaryButton} type="button" onClick={createTransfer}>{copy.confirm}<ArrowRight size={17} /></button></div>
              </>
            ) : null}
            {sendStep === "done" && selectedTransfer ? (
              <div className={styles.successCard}>
                <span className={styles.successIcon}><Check size={27} /></span>
                <span className={styles.fieldLabel}>T TRANSFERT · REÇU ÉLECTRONIQUE</span>
                <h2>Votre argent est en route.</h2>
                <p>Un reçu a été créé pour votre transfert vers {selectedTransfer.recipient}.</p>
                <div className={styles.receiptAmount}>{money(selectedTransfer.sendAmount, selectedTransfer.sendCurrency, localeTag)}</div>
                <div className={styles.reviewSummary}>
                  <SummaryRow label="Référence" value={selectedTransfer.receiptNumber} />
                  <SummaryRow label="Le bénéficiaire reçoit" value={money(selectedTransfer.receiveAmount, selectedTransfer.currency, localeTag)} />
                  <SummaryRow label="Statut" value="En cours de traitement" />
                </div>
                <div className={styles.buttonRow}>
                  <button className={styles.textButton} type="button" onClick={() => onNavigate("tracking")}>Suivre le transfert</button>
                  <button className={styles.primaryButton} type="button" onClick={() => { setSelectedReceipt(selectedTransfer); onNavigate("receipt"); }}>Voir le reçu <ArrowRight size={17} /></button>
                </div>
              </div>
            ) : null}
          </section>
          <aside className={styles.quoteAside}>
            <span className={styles.asideLabel}>VOTRE DEVIS, EN UN COUP D’ŒIL</span>
            <h3>Tout est clair.<br /><em>Avant de confirmer.</em></h3>
            <div className={styles.quoteAmount}><span>Le bénéficiaire reçoit</span><strong>{money(receive, "XAF", localeTag)}</strong></div>
            <div className={styles.quoteDetail}><span>Frais de transfert · {(feeRateFor(activeCountry) * 100).toFixed(0)} %</span><strong>{money(serviceFee, "XAF", localeTag)}</strong></div>
            <div className={styles.quoteDetail}><span>Total à régler</span><strong>{money(numericAmount + totalFees, "XAF", localeTag)}</strong></div>
            <p className={styles.quoteFoot}><ShieldCheck size={16} /> Tarifs en FCFA · grille fournie par T Transfert.</p>
          </aside>
        </div>
      </div>
    );
  }

  if (screen === "history") {
    if (activeActor === "admin") {
      return (
        <div className={styles.pageWrap}>
          <PageIntro eyebrow="SUIVI DES OPÉRATIONS" title="Toutes les transactions." description="Consultez les opérations enregistrées dans les points de vente et ouvrez chaque reçu." />
          <section className={styles.listCard}>
            {operations.map((operation) => (
              <button className={styles.operationRow} key={operation.id} type="button" onClick={() => { setSelectedOperation(operation); onNavigate("receipt"); }}>
                <span><strong>{operation.senderName} → {operation.recipientName}</strong><small>{operation.receiptNumber} · {countryName(operation.sourceCountry)} → {countryName(operation.destinationCountry)}</small></span>
                <strong>{money(operation.amountSent, operation.sourceCurrency, localeTag)}</strong>
                <OperationStatus status={operation.status} />
                <ChevronRight size={17} />
              </button>
            ))}
          </section>
        </div>
      );
    }
    const pointOperationHistory = operations.filter((operation) =>
      operation.sourcePointId === activePointId || operation.destinationPointId === activePointId,
    );
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="JOURNAL DU POINT DE VENTE" title="Les opérations du guichet." description={`${activePoint?.name ?? "Point de vente"} · ${activePoint?.city ?? countryName(activeCountry)}. Consultez les dépôts enregistrés et les paiements remis.`} />
        <section className={styles.listCard}>
          {pointOperationHistory.map((operation) => (
            <button className={styles.operationRow} key={operation.id} type="button" onClick={() => { setSelectedOperation(operation); onNavigate("receipt"); }}>
              <span><strong>{operation.senderName} → {operation.recipientName}</strong><small>{operation.receiptNumber} · {operation.sourcePointId === activePointId ? "Dépôt enregistré ici" : "Paiement remis ici"}</small></span>
              <strong>{money(operation.amountSent, operation.sourceCurrency, localeTag)}</strong>
              <OperationStatus status={operation.status} />
              <ChevronRight size={17} />
            </button>
          ))}
          {!pointOperationHistory.length ? <EmptyState title="Aucune opération enregistrée dans ce point de vente" action={() => onNavigate("agent")} actionText="Enregistrer un dépôt" /> : null}
        </section>
      </div>
    );
  }

  if (screen === "receipt" && selectedOperation) {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="REÇU DE TRANSACTION" title="Preuve de l’opération." description="Reçu de démonstration — vérifiez les informations avant impression." />
        <section className={styles.receiptPaper}>
          <div className={styles.receiptTop}><BrandMark /><span>T TRANSFERT<br /><small>SÉNÉGAL ↔ TCHAD · REÇU</small></span><ChadFlag /></div>
          <h2>{selectedOperation.status === "paid" ? "Paiement remis" : selectedOperation.status === "cancelled" ? "Opération annulée" : "Dépôt enregistré"}</h2>
          <p>Référence unique : {selectedOperation.receiptNumber}</p>
          <div className={styles.receiptTotal}>{money(selectedOperation.amountSent, selectedOperation.sourceCurrency, localeTag)}</div>
          <div className={styles.reviewSummary}>
            <SummaryRow label="Expéditeur" value={`${selectedOperation.senderName}${selectedOperation.senderPhone ? ` · ${selectedOperation.senderPhone}` : ""}`} />
            <SummaryRow label="Bénéficiaire" value={`${selectedOperation.recipientName}${selectedOperation.recipientPhone ? ` · ${selectedOperation.recipientPhone}` : ""}`} />
            <SummaryRow label="Trajet" value={`${countryName(selectedOperation.sourceCountry)} → ${countryName(selectedOperation.destinationCountry)}`} />
            <SummaryRow label="Frais de transfert" value={`${(selectedOperation.feeRate * 100).toFixed(0)} % · ${money(selectedOperation.feeAmount, selectedOperation.sourceCurrency, localeTag)}`} />
            <SummaryRow label="Montant net à recevoir" value={money(selectedOperation.amountToReceive, selectedOperation.destinationCurrency, localeTag)} prominent />
            <SummaryRow label="Point de dépôt" value={selectedOperation.sourcePointName} />
            <SummaryRow label="Agent au dépôt" value={selectedOperation.recordedBy} />
            <SummaryRow label="Point de retrait" value={selectedOperation.destinationPointName} />
            <SummaryRow label="Agent au retrait" value={selectedOperation.paidBy ?? (selectedOperation.status === "cancelled" ? "Aucun paiement — opération annulée" : "En attente de paiement")} />
            <SummaryRow label="Statut" value={operationStatusLabel(selectedOperation.status)} />
            <SummaryRow label="Date du dépôt" value={new Date(selectedOperation.createdAt).toLocaleString(localeTag)} />
            {selectedOperation.paidAt ? <SummaryRow label="Date du paiement" value={new Date(selectedOperation.paidAt).toLocaleString(localeTag)} /> : null}
            {selectedOperation.cancellationReason ? <SummaryRow label="Annulé par, le, motif" value={`${selectedOperation.cancelledBy ?? ""} · ${selectedOperation.cancelledAt ? new Date(selectedOperation.cancelledAt).toLocaleString(localeTag) : ""} · ${selectedOperation.cancellationReason}`} /> : null}
          </div>
          {activeActor === "admin" && selectedOperation.status === "awaiting_payout" ? (
            <section className={styles.cancellationPanel} aria-label="Annuler l’opération">
              <label className={styles.formField}>Motif obligatoire de l’annulation<textarea value={cancellationReason} onChange={(event) => { setCancellationReason(event.target.value); setCancellationError(""); }} rows={3} /></label>
              {cancellationError ? <p className={styles.fieldError} role="alert">{cancellationError}</p> : null}
              <button className={styles.textButton} type="button" onClick={cancelOperation}>Annuler cette opération</button>
            </section>
          ) : null}
          <div className={styles.operationQr}>
            {qrDataUrl ? <span className={styles.qrImage} role="img" aria-label={`QR code de démonstration pour le reçu ${selectedOperation.receiptNumber}`} style={{ backgroundImage: `url("${qrDataUrl}")` }} /> : null}
            {qrError ? <p className={styles.fieldError} role="alert">{qrError}</p> : null}
            <p>QR de démonstration : il contient la référence de ce reçu. La vérification officielle devra être reliée à un service sécurisé.</p>
          </div>
          <p className={styles.simulationNote}>Le montant net est affiché sans conversion entre XOF et XAF ; la règle de conversion reste à confirmer.</p>
          <div className={styles.buttonRow}>
            <button className={styles.textButton} type="button" onClick={() => onNavigate(activeActor === "admin" ? "history" : "agent")}>Retour aux opérations</button>
            <button className={styles.primaryButton} type="button" onClick={() => window.print()}><Printer size={16} /> Imprimer le reçu</button>
          </div>
        </section>
        <p className={styles.simulationNote}>Les noms et coordonnées affichés sont des données de démonstration. La maquette ne déplace pas de fonds.</p>
      </div>
    );
  }

  if (screen === "agent") {
    const inactivePoint = !activePoint || !activePoint.active;
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow={`AGENT · ${countryName(activeCountry).toUpperCase()}`} title="Le guichet des transferts." description="Enregistrez le dépôt au départ ou remettez les fonds au bénéficiaire au point d’arrivée." />
        <div className={styles.activePointBanner}><Building2 size={19} /><span><strong>{activePoint?.name ?? "Point de vente non configuré"}</strong><small>{activePoint?.city ?? countryName(activeCountry)} · {activeAgentName}</small></span><span className={inactivePoint ? styles.pointInactive : styles.pointActive}>{inactivePoint ? "Désactivé" : "Ouvert"}</span></div>
        <div className={styles.actionTabs}>
          <button type="button" className={agentPanel === "deposit" ? styles.actionTabActive : ""} onClick={() => setAgentPanel("deposit")}>Enregistrer un dépôt</button>
          <button type="button" className={agentPanel === "payout" ? styles.actionTabActive : ""} onClick={() => setAgentPanel("payout")}>Remettre des fonds <span>{awaitingPayouts.length}</span></button>
        </div>
        {agentPanel === "deposit" ? (
          <section className={styles.agentCard}>
            <span className={styles.fieldLabel}>NOUVEAU TRANSFERT · DÉPÔT EN ESPÈCES</span>
            <div className={styles.operationCorridor}><strong>{countryName(activeCountry)} · {countryCurrency}</strong><ArrowRight size={17} /><strong>{countryName(activeCountry === "SN" ? "TD" : "SN")} · {currencyFor(activeCountry === "SN" ? "TD" : "SN")}</strong></div>
            <form onSubmit={recordDeposit}>
              <div className={styles.operationFormGrid}>
                <label className={styles.formField}>Nom de l’expéditeur<input required value={senderName} onChange={(event) => setSenderName(event.target.value)} placeholder="Nom complet" /></label>
                <label className={styles.formField}>Téléphone de l’expéditeur<input value={senderPhone} onChange={(event) => setSenderPhone(event.target.value)} placeholder="+221…" /></label>
                <label className={styles.formField}>Nom du bénéficiaire<input required value={recipientName} onChange={(event) => setRecipientName(event.target.value)} placeholder="Nom complet" /></label>
                <label className={styles.formField}>Téléphone du bénéficiaire<input value={recipientPhone} onChange={(event) => setRecipientPhone(event.target.value)} placeholder="+235…" /></label>
                <label className={styles.formField}>Point de retrait au {countryName(activeCountry === "SN" ? "TD" : "SN")}<select required value={destinationPointId} onChange={(event) => setDestinationPointId(event.target.value)}><option value="">Choisir une agence</option>{destinationPoints.map((point) => <option key={point.id} value={point.id}>{point.name} · {point.city}</option>)}</select></label>
                <label className={styles.formField}>Montant remis par l’expéditeur<input required type="number" min="1" step="1" value={operationAmount} onChange={(event) => setOperationAmount(event.target.value)} placeholder={`Montant en ${countryCurrency}`} /></label>
              </div>
              {numericOperationAmount > 0 ? <div className={styles.operationQuote}>
                <SummaryRow label={`Frais (${(feeRate * 100).toFixed(0)} %)`} value={money(operationFee, countryCurrency, localeTag)} />
                <SummaryRow label="Montant net à remettre" value={money(amountToReceive, currencyFor(activeCountry === "SN" ? "TD" : "SN"), localeTag)} prominent />
                <p>Hypothèse de démonstration : 1 XOF = 1 XAF. Le taux de parité est à confirmer avant mise en service.</p>
              </div> : null}
              {operationError ? <p className={styles.fieldError} role="alert">{operationError}</p> : null}
              <button className={styles.primaryButton} type="submit" disabled={inactivePoint || !destinationPoints.length}>Enregistrer le dépôt reçu <Check size={16} /></button>
            </form>
            {inactivePoint ? <p className={styles.fieldError}>Ce profil n’est rattaché à aucun point de vente actif. Contactez l’administration.</p> : null}
            <p className={styles.simulationNote}>Le dépôt est déclaré reçu par l’agent. Le paiement au bénéficiaire reste en attente jusqu’à confirmation par l’agence d’arrivée.</p>
          </section>
        ) : (
          <section className={styles.agentCard}>
            <span className={styles.fieldLabel}>TRANSFERTS À PAYER DANS CE POINT DE VENTE</span>
            <div className={styles.accountLookup}>
              <label className={styles.formField}>Code du QR bénéficiaire
                <input
                  value={payoutAccountCode}
                  onChange={(event) => {
                    setPayoutAccountCode(event.target.value);
                    setVerifiedPayoutAccount(false);
                    setPayoutAccountError("");
                  }}
                  placeholder="Scannez ou saisissez le code du client"
                  aria-label="Code du QR bénéficiaire"
                />
              </label>
              <button className={styles.textButton} type="button" onClick={verifyPayoutAccount}>Vérifier le compte client</button>
              {payoutAccountError ? <p className={styles.fieldError} role="alert">{payoutAccountError}</p> : null}
              {verifiedPayoutAccount ? <p className={styles.accountVerified} role="status">Compte reconnu : {demoClientAccount.name}. Les transferts non payés apparaissent ci-dessous.</p> : null}
            </div>
            {selectedPayout ? (
              <>
                <div className={styles.payoutCard}>
                  {verifiedPayoutAccount ? <SummaryRow label="Solde à remettre" value={money(accountPayouts.reduce((sum, operation) => sum + operation.amountToReceive, 0), selectedPayout.destinationCurrency, localeTag)} prominent /> : null}
                  <SummaryRow label="Référence" value={selectedPayout.receiptNumber} />
                  <SummaryRow label="Bénéficiaire" value={selectedPayout.recipientName} />
                  <SummaryRow label="Téléphone" value={selectedPayout.recipientPhone || "Non renseigné"} />
                  <SummaryRow label="Agence de départ" value={selectedPayout.sourcePointName} />
                  <SummaryRow label="Montant à remettre" value={money(selectedPayout.amountToReceive, selectedPayout.destinationCurrency, localeTag)} prominent />
                  <SummaryRow label="Dépôt enregistré par" value={selectedPayout.recordedBy} />
                  <label className={styles.identityCheck}><input type="checkbox" checked={payoutIdentityConfirmed} onChange={(event) => setPayoutIdentityConfirmed(event.target.checked)} /><span>J’ai vérifié l’identité du bénéficiaire et le transfert n’a pas déjà été payé.</span></label>
                  <button className={styles.primaryButton} type="button" disabled={!payoutIdentityConfirmed} onClick={confirmPayout}>Confirmer la remise des fonds <Check size={16} /></button>
                </div>
                {accountPayouts.length > 1 ? <div className={styles.pendingList}><strong>Autres transferts à payer</strong>{accountPayouts.filter((operation) => operation.id !== selectedPayout.id).map((operation) => <button key={operation.id} type="button" onClick={() => { setSelectedOperation(operation); setPayoutIdentityConfirmed(false); }}><span>{operation.recipientName} · {operation.receiptNumber}</span><strong>{money(operation.amountToReceive, operation.destinationCurrency, localeTag)}</strong></button>)}</div> : null}
              </>
            ) : <EmptyState title={verifiedPayoutAccount ? `Aucun transfert en attente pour ${demoClientAccount.name}` : "Aucun transfert en attente de paiement ici"} action={() => {
              if (verifiedPayoutAccount) {
                setPayoutAccountCode("");
                setVerifiedPayoutAccount(false);
              } else {
                setAgentPanel("deposit");
              }
            }} actionText={verifiedPayoutAccount ? "Rechercher un autre bénéficiaire" : "Enregistrer un nouveau dépôt"} />}
            <p className={styles.simulationNote}>Ne remettez les espèces qu’après vérification du bénéficiaire. La confirmation est simulée.</p>
          </section>
        )}
      </div>
    );
  }

  if (screen === "admin") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="ADMINISTRATION · SÉNÉGAL ↔ TCHAD" title="L’activité, en un regard." description="Suivez les opérations et les frais perçus, puis gérez les points de vente des deux pays." />
        <div className={styles.actionTabs}>
          <button type="button" className={adminPanel === "dashboard" ? styles.actionTabActive : ""} onClick={() => setAdminPanel("dashboard")}>Tableau de bord</button>
          <button type="button" className={adminPanel === "points" ? styles.actionTabActive : ""} onClick={() => setAdminPanel("points")}>Points de vente <span>{pointsOfSale.length}</span></button>
        </div>
        {adminPanel === "dashboard" ? (
          <>
            <div className={styles.dateFilters}>
              <CalendarDays size={17} />
              <label>Période<select value={dateRange} onChange={(event) => setDateRange(event.target.value as typeof dateRange)}><option value="today">Aujourd’hui</option><option value="week">Cette semaine</option><option value="month">Ce mois</option><option value="custom">Période personnalisée</option></select></label>
              {dateRange === "custom" ? <><label>Du<input type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label><label>Au<input type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label></> : null}
            </div>
            <div className={styles.metricsGrid}>
              <MetricCard label="Volume total des opérations" value={`${money(operationTotals.volumeXof, "XOF", localeTag)} · ${money(operationTotals.volumeXaf, "XAF", localeTag)}`} detail={`${operationTotals.count} transaction(s), hors annulations · XOF · XAF`} />
              <MetricCard label="Fonds reçus depuis le Sénégal" value={money(operationTotals.fromSenegal, "XOF", localeTag)} detail="Montants déposés au Sénégal" />
              <MetricCard label="Fonds reçus depuis le Tchad" value={money(operationTotals.fromChad, "XAF", localeTag)} detail="Montants déposés au Tchad" />
              <MetricCard label="Revenus des frais" value={`${money(operationTotals.feesXof, "XOF", localeTag)} · ${money(operationTotals.feesXaf, "XAF", localeTag)}`} detail="Frais conservés par devise · hors annulations" />
              <MetricCard label="Bénéfice selon la règle retenue" value={`${money(operationTotals.feesXof, "XOF", localeTag)} · ${money(operationTotals.feesXaf, "XAF", localeTag)}`} detail="Total des frais ; salaires gérés séparément" />
              <MetricCard label="Commissions par opération" value="Aucune" detail="Les agents sont rémunérés par salaire mensuel" />
            </div>
            <div className={styles.statusSummary}>
              <SummaryRow label="Transactions payées" value={String(operationTotals.paid)} />
              <SummaryRow label="En attente de paiement" value={String(operationTotals.waiting)} />
              <SummaryRow label="Transactions annulées" value={String(operationTotals.cancelled)} />
            </div>
            <section className={styles.listCard}>
              <div className={styles.operationListHeading}><h2>Opérations récentes</h2><button className={styles.textButton} type="button" onClick={() => onNavigate("history")}>Tout afficher <ArrowRight size={15} /></button></div>
              {filteredOperations.slice(0, 6).map((operation) => (
                <button className={styles.operationRow} key={operation.id} type="button" onClick={() => { setSelectedOperation(operation); onNavigate("receipt"); }}>
                  <span><strong>{operation.senderName} → {operation.recipientName}</strong><small>{operation.receiptNumber} · {countryName(operation.sourceCountry)} → {countryName(operation.destinationCountry)}</small></span>
                  <strong>{money(operation.amountSent, operation.sourceCurrency, localeTag)}</strong>
                  <OperationStatus status={operation.status} />
                  <ChevronRight size={17} />
                </button>
              ))}
            </section>
            <p className={styles.simulationNote}>Le bénéfice affiché correspond ici aux frais perçus, sans déduction de commissions. Les salaires et autres charges ne sont pas inclus.</p>
          </>
        ) : (
          <>
            <form className={styles.pointCreateForm} onSubmit={createPointOfSale}>
              <span className={styles.fieldLabel}>AJOUTER UN POINT DE VENTE</span>
              <div className={styles.operationFormGrid}>
                <label className={styles.formField}>Nom de l’agence<input required value={newPointName} onChange={(event) => setNewPointName(event.target.value)} placeholder="Ex. Agence Liberté" /></label>
                <label className={styles.formField}>Ville<input required value={newPointCity} onChange={(event) => setNewPointCity(event.target.value)} placeholder="Ex. Dakar" /></label>
                <label className={styles.formField}>Pays<select value={newPointCountry} onChange={(event) => setNewPointCountry(event.target.value as CountryCode)}><option value="SN">Sénégal</option><option value="TD">Tchad</option></select></label>
              </div>
              {pointError ? <p className={styles.fieldError} role="alert">{pointError}</p> : null}
              <button className={styles.primaryButton} type="submit"><Plus size={16} /> Ajouter le point de vente</button>
            </form>
            <div className={styles.pointList}>
              {pointsOfSale.map((point) => (
                <section className={styles.pointCard} key={point.id}>
                  <div className={styles.pointCardHeading}><Building2 size={19} /><span><strong>{point.name}</strong><small>{point.city} · {countryName(point.country)}</small></span><button type="button" className={point.active ? styles.pointActive : styles.pointInactive} onClick={() => updatePoint(point.id, { active: !point.active })}>{point.active ? "Actif · Désactiver" : "Désactivé · Activer"}</button></div>
                  <div className={styles.pointStats}>
                    <span>Dépôts enregistrés : <strong>{operations.filter((operation) => operation.sourcePointId === point.id).length}</strong></span>
                    <span>Paiements remis : <strong>{operations.filter((operation) => operation.destinationPointId === point.id && operation.status === "paid").length}</strong></span>
                    <span>Frais associés : <strong>{money(operations.filter((operation) => operation.sourcePointId === point.id && operation.status !== "cancelled" && operation.sourceCurrency === "XOF").reduce((sum, operation) => sum + operation.feeAmount, 0), "XOF", localeTag)} · {money(operations.filter((operation) => operation.sourcePointId === point.id && operation.status !== "cancelled" && operation.sourceCurrency === "XAF").reduce((sum, operation) => sum + operation.feeAmount, 0), "XAF", localeTag)}</strong></span>
                  </div>
                  <div className={styles.operationFormGrid}>
                    <label className={styles.formField}>Nom du point de vente<input value={point.name} onChange={(event) => updatePoint(point.id, { name: event.target.value })} /></label>
                    <label className={styles.formField}>Ville<input value={point.city} onChange={(event) => updatePoint(point.id, { city: event.target.value })} /></label>
                  </div>
                  <label className={styles.formField}>Agents affectés (séparés par une virgule)<input value={point.agents.join(", ")} onChange={(event) => updatePoint(point.id, { agents: event.target.value.split(",").map((agent) => agent.trim()).filter(Boolean) })} placeholder="Nom des agents" /></label>
                  <p className={styles.simulationNote}>Les opérations enregistrées dans cette agence lui resteront rattachées.</p>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }
  if (screen === "tracking") {
    const activeTransfer = transfers.find((transfer) => transfer.id === latestTransferId) ?? transfers[0];
    if (!activeTransfer) return <div className={styles.pageWrap}><EmptyState title="Aucun transfert à suivre" action={() => onNavigate("send")} actionText="Commencer un transfert" /></div>;
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="SUIVI EN DIRECT" title="Votre transfert avance." description={`Référence ${activeTransfer.id} · vers ${activeTransfer.country}`} />
        <section className={styles.trackingCard}>
          <div className={styles.trackingStatus}><span className={styles.pulseDot} /><span>{statusLabel(activeTransfer.status)}</span><strong>{money(activeTransfer.receiveAmount, activeTransfer.currency, localeTag)}</strong></div>
          <div className={styles.timeline}>
            <TimelineItem title="Transfert confirmé" detail="Votre demande est sécurisée" complete />
            <TimelineItem title="En cours de traitement" detail="Nous transmettons votre transfert" complete />
            <TimelineItem title="Prêt à être reçu" detail={`${activeTransfer.recipient} sera informé`} complete={activeTransfer.status === "paid"} />
          </div>
          {activeTransfer.status === "processing" ? <button className={styles.primaryButton} type="button" onClick={() => updateTransferStatus(activeTransfer.id, "paid")}>Simuler la confirmation de réception <Check size={16} /></button> : null}
          <p className={styles.simulationNote}>État de démonstration — aucun transfert réel n’a lieu.</p>
        </section>
      </div>
    );
  }

  if (screen === "receipt") {
    const receipt = selectedReceipt ?? transfers.find((transfer) => transfer.id === latestTransferId) ?? transfers[0];
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="REÇU ÉLECTRONIQUE" title="Votre preuve d’envoi." description="Un récapitulatif clair, à conserver ou partager." />
        {receipt ? (
          <div className={styles.receiptPaper}>
            <div className={styles.receiptTop}><BrandMark /><span>T TRANSFERT<br /><small>REÇU ÉLECTRONIQUE</small></span><ChadFlag /></div>
            <h2>Transfert {statusLabel(receipt.status).toLowerCase()}</h2><p>Référence {receipt.id}</p>
            <div className={styles.receiptTotal}>{money(receipt.sendAmount, receipt.sendCurrency, localeTag)}</div>
            <div className={styles.reviewSummary}>
              <SummaryRow label="Référence du reçu" value={receipt.receiptNumber} />
              <SummaryRow label="Bénéficiaire" value={receipt.recipient} />
              <SummaryRow label="Destination" value={receipt.country} />
              <SummaryRow label="Montant reçu" value={money(receipt.receiveAmount, receipt.currency, localeTag)} />
              <SummaryRow label="Date" value={new Date(receipt.date).toLocaleString(localeTag)} />
            </div>
            <button className={styles.primaryButton} type="button" onClick={() => window.print()}><Download size={16} /> Enregistrer le reçu</button>
          </div>
        ) : <EmptyState title="Aucun reçu disponible" action={() => onNavigate("send")} actionText="Envoyer de l’argent" />}
      </div>
    );
  }

  if (screen === "onboarding") {
    const steps = ["Votre numéro", "Code de vérification", "Votre identité", "Votre code PIN"];
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="VOTRE COMPTE, EN TOUTE SÉRÉNITÉ" title="Tout commence ici." description="Quelques étapes simples pour prendre soin de votre compte." />
        <section className={styles.onboardingCard}>
          <div className={styles.onboardingProgress}>{steps.map((step, index) => <span className={index <= otpStep ? styles.progressActive : ""} key={step} />)}</div>
          <small>ÉTAPE {otpStep + 1} SUR {steps.length}</small>
          <h2>{["Quel est votre numéro ?", "Vérifiez votre téléphone.", "Vérifions votre identité.", "Choisissez votre code PIN."][otpStep]}</h2>
          <p>{["Nous vous enverrons un code à usage unique.", "Saisissez le code à 6 chiffres affiché ci-dessous.", "La vérification est simulée dans cette maquette.", "Ce code ne sera pas réellement enregistré."][otpStep]}</p>
          {otpStep === 0 ? <label className={styles.formField}>Numéro de téléphone<input defaultValue="+33 6 12 34 56 78" /></label> : null}
          {otpStep === 1 ? <label className={styles.formField}>Code à 6 chiffres<input inputMode="numeric" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))} placeholder="123456" /><span>Code de démonstration : 123456</span></label> : null}
          {otpStep === 2 ? <button className={styles.kycUpload} type="button" onClick={() => setSecurityNotice("Document de démonstration ajouté.")}><UserRound size={20} /><span>Ajouter une pièce d’identité<small>Aucun fichier n’est envoyé dans cette maquette.</small></span><Plus size={16} /></button> : null}
          {otpStep === 3 ? <label className={styles.formField}>Code PIN<input inputMode="numeric" maxLength={4} placeholder="••••" /><span>La biométrie sera également simulée.</span></label> : null}
          {securityNotice ? <p className={styles.successMessage} role="status">{securityNotice}</p> : null}
          <button className={styles.primaryButton} type="button" onClick={() => {
            if (otpStep === 1 && otp !== "123456") { setSecurityNotice("Code incorrect. Essayez le code de démonstration 123456."); return; }
            setOtpStep((step) => (step + 1) % steps.length);
            setOtp("");
            setSecurityNotice(otpStep === 3 ? "Compte de démonstration prêt. KYC en revue." : "");
          }}>{otpStep === 3 ? "Terminer" : "Continuer"} <ArrowRight size={16} /></button>
          <p className={styles.simulationNote}>Inscription, OTP, KYC, PIN et biométrie sont simulés.</p>
        </section>
      </div>
    );
  }

  if (screen === "supportDesk") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="ESPACE SUPPORT" title="Des dossiers suivis de près." description="Retrouvez les demandes clients et accompagnez leur résolution." />
        <div className={styles.adminGrid}>
          <section className={styles.adminCard}>
            <span className={styles.fieldLabel}>TT-SUP-2049 · LITIGE</span>
            <SummaryRow label="Cliente" value="Amina Mahamat" />
            <SummaryRow label="Motif" value="Transfert non reçu" />
            <SummaryRow label="Statut" value="En cours d’analyse" />
            <button className={styles.primaryButton} type="button" onClick={() => setSupportDeskNotice("Réponse simulée envoyée à Amina Mahamat.")}>Répondre à la cliente <ArrowRight size={16} /></button>
            {supportDeskNotice.startsWith("Réponse simulée") ? <p className={styles.successMessage} role="status">{supportDeskNotice}</p> : null}
          </section>
          <section className={styles.adminCard}>
            <span className={styles.fieldLabel}>TT-SUP-2051 · QUESTION</span>
            <SummaryRow label="Client" value="Moussa Saleh" />
            <SummaryRow label="Motif" value="Délai de transfert" />
            <SummaryRow label="Statut" value="Nouveau dossier" />
            <button className={styles.textButton} type="button" onClick={() => setSupportDeskNotice("Dossier TT-SUP-2051 marqué comme examiné.")}>Marquer comme examiné <Check size={15} /></button>
            {supportDeskNotice.includes("TT-SUP-2051") ? <p className={styles.successMessage} role="status">{supportDeskNotice}</p> : null}
          </section>
        </div>
        <p className={styles.simulationNote}>Dossiers et réponses fictifs — aucune donnée client réelle n’est consultée.</p>
      </div>
    );
  }

  if (screen === "compliance") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="ESPACE CONFORMITÉ" title="Les contrôles en toute clarté." description="Examinez les dossiers de démonstration signalés pour vérification." />
        <div className={styles.adminGrid}>
          <section className={styles.adminCard}>
            <span className={styles.fieldLabel}>DOSSIER KYC · TT-KYC-1082</span>
            <SummaryRow label="Cliente" value="Amina Mahamat" />
            <SummaryRow label="Vérification" value="Pièce d’identité" />
            <SummaryRow label="Statut" value={complianceStatus || "En attente de revue"} />
            <div className={styles.buttonRow}>
              <button className={styles.textButton} type="button" onClick={() => setComplianceStatus("Approuvé (simulation)")}>Approuver</button>
              <button className={styles.textButton} type="button" onClick={() => setComplianceStatus("Vérification demandée (simulation)")}>Demander une vérification</button>
            </div>
          </section>
          <section className={styles.adminCard}>
            <span className={styles.fieldLabel}>ALERTE TRANSFERT · TT-2048</span>
            <SummaryRow label="Motif" value="Contrôle complémentaire" />
            <SummaryRow label="Montant" value="250 000 FCFA" />
            <SummaryRow label="Statut" value="En revue" />
            <div className={styles.auditNote}><ShieldCheck size={18} /> Les contrôles sont fictifs et ne déclenchent aucune action réelle.</div>
          </section>
        </div>
        <p className={styles.simulationNote}>Dossiers fictifs — cette maquette ne réalise aucun contrôle réglementaire.</p>
      </div>
    );
  }

  if (screen === "security") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="VOTRE COMPTE" title="La sécurité, en confiance." description="Gardez le contrôle de vos appareils et de vos préférences." />
        <div className={styles.preferenceList}>
          <Preference icon={<LockKeyhole size={20} />} title="Code PIN" detail="Dernière modification aujourd’hui" action="Modifier" onClick={() => setSecurityNotice("Modification du PIN simulée.")} />
          <Preference icon={<Smartphone size={20} />} title="Connexion biométrique" detail="Face ID ou empreinte, sur cet appareil" action="Activer" onClick={() => setSecurityNotice("Biométrie activée pour cette démonstration.")} />
          <Preference icon={<ShieldCheck size={20} />} title="Vérification en deux étapes" detail="Un code protège chaque nouvel appareil" action="Activée" onClick={() => setSecurityNotice("La vérification en deux étapes est simulée.")} />
          <Preference icon={<CreditCard size={20} />} title="Appareils de confiance" detail="iPhone 15 · Paris · Aujourd’hui" action="Gérer" onClick={() => setSecurityNotice("Liste des appareils de démonstration.")} />
        </div>
        {securityNotice ? <p className={styles.successMessage} role="status">{securityNotice}</p> : null}
        <p className={styles.simulationNote}>Les réglages présentés sont visuels et ne changent aucune sécurité réelle.</p>
      </div>
    );
  }

  if (screen === "support" || screen === "dispute") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="ON EST LÀ POUR VOUS" title={screen === "dispute" ? "Parlons de votre transfert." : "Comment pouvons-nous aider ?"} description="Une question, un doute ? Notre équipe est là, simplement." />
        {disputeCreated ? <div className={styles.successPanel}><span className={styles.successIcon}><Check size={24} /></span><h2>Votre demande est bien notée.</h2><p>Référence du dossier : TT-SUP-2049. Réponse simulée sous 24 heures.</p><button className={styles.textButton} type="button" onClick={() => setDisputeCreated(false)}>Ouvrir une autre demande</button></div> : (
          <div className={styles.supportGrid}>
            <section className={styles.supportCard}><CircleHelp size={22} /><h3>Une réponse tout de suite</h3><p>Consultez les réponses aux questions les plus fréquentes.</p><button className={styles.textButton} type="button" onClick={() => setSupportMessage("Les transferts simulés apparaissent dans votre Historique.")}>Voir les questions <ArrowUpRight size={15} /></button></section>
            <section className={styles.supportCard}><h3>Écrivez-nous</h3><p>Expliquez-nous ce qui se passe. Nous vous répondons au plus vite.</p><label className={styles.formField}>Votre message<textarea value={supportMessage} onChange={(event) => setSupportMessage(event.target.value)} placeholder="Décrivez votre demande…" rows={4} /></label><button className={styles.primaryButton} type="button" disabled={supportMessage.trim().length < 8} onClick={() => setDisputeCreated(true)}>Envoyer la demande <ArrowRight size={16} /></button><small>Envoi simulé — aucune demande n’est transmise.</small></section>
          </div>
        )}
      </div>
    );
  }

  if (screen === "notifications") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="RESTEZ INFORMÉ" title="Les nouvelles importantes." description="Les mises à jour essentielles, sans bruit inutile." />
        <div className={styles.notificationList}>
          <Notification icon={<Check size={17} />} title="Votre transfert est arrivé" detail="Amina Mahamat a reçu 2 604 FCFA." date="Aujourd’hui · 14:18" />
          <Notification icon={<Clock3 size={17} />} title="Votre transfert est en chemin" detail="Mamadou Diop recevra bientôt votre envoi." date="26 novembre · 09:42" />
          <Notification icon={<ShieldCheck size={17} />} title="Votre compte est protégé" detail="Aucune connexion inhabituelle détectée." date="21 novembre · 08:10" />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.homeWrap}>
      <section className={styles.mobileWallet}>
        <div className={styles.mobileBrandRow}>
          <div className={styles.mobileBrand}>
            <BrandMark />
            <strong>T TRANSFERT</strong>
            <ChadFlag />
          </div>
          <button type="button" className={styles.mobileSettings} onClick={() => onNavigate("documentation")} aria-label="Ouvrir les réglages et la documentation">
            <Settings size={22} />
          </button>
        </div>
        <div className={styles.mobileBalance}>
          <span>{copy.available}</span>
          <button
            type="button"
            className={styles.balanceVisibility}
            onClick={() => setBalanceHidden((hidden) => !hidden)}
            aria-label={balanceHidden ? "Afficher le solde" : "Masquer le solde"}
          >
            {balanceHidden ? <Eye size={21} /> : <EyeOff size={21} />}
          </button>
          <strong aria-live="polite">
            {balanceHidden ? <span className={styles.balanceDots} aria-label="Solde masqué">••••••••</span> : money(clientBalance, "XAF", localeTag)}
          </strong>
          <small>Compte principal · FCFA</small>
        </div>
        <button className={styles.mobileQrCard} type="button" onClick={() => setShowQrCode(true)}>
          <span className={styles.qrTile}>
            {clientQrDataUrl ? <span className={styles.qrActualTile} role="img" aria-label="QR code du compte bénéficiaire" style={{ backgroundImage: `url("${clientQrDataUrl}")` }} /> : (
              <span className={styles.qrPattern} aria-hidden="true">
                {qrPattern.flatMap((row, rowIndex) => [...row].map((cell, columnIndex) => (
                  <i className={cell === "1" ? styles.qrPixel : ""} key={`${rowIndex}-${columnIndex}`} />
                )))}
              </span>
            )}
            <span className={styles.qrAction}><QrCode size={16} /> Mon code</span>
          </span>
          <span className={styles.qrCardCopy}>
            <small>T TRANSFERT</small>
            <strong>Recevez de l’argent,<br />en un instant.</strong>
            <span>Votre code de démonstration <ArrowRight size={14} /></span>
          </span>
          <span className={styles.qrCardMark} aria-hidden="true">T</span>
        </button>
      </section>
      <div className={styles.mobileHomeContent}>
      <div className={styles.mobileQuickActions}>
        <QuickAction icon={<Send size={25} />} label={locale === "fr" ? "Envoyer" : "Send"} tone="blue" onClick={() => onNavigate("send")} />
        <QuickAction icon={<Banknote size={25} />} label={locale === "fr" ? "Retrait" : "Cash out"} tone="yellow" onClick={() => onNavigate(activeActor === "client" ? "history" : "agent")} />
        <QuickAction icon={<Smartphone size={25} />} label={locale === "fr" ? "Tarifs" : "Tariffs"} tone="cyan" onClick={() => onNavigate("tariffs")} />
        <QuickAction icon={<Vault size={25} />} label={locale === "fr" ? "Sécurité" : "Security"} tone="pink" onClick={() => onNavigate("security")} />
        <QuickAction icon={<Gift size={25} />} label={locale === "fr" ? "Notifications" : "Updates"} tone="green" onClick={() => onNavigate("notifications")} />
        <QuickAction icon={<CreditCard size={25} />} label={locale === "fr" ? "Historique" : "Activity"} tone="purple" onClick={() => onNavigate("history")} />
        <QuickAction icon={<ReceiptText size={25} />} label={locale === "fr" ? "Reçus" : "Receipts"} tone="sand" onClick={() => onNavigate("history")} />
        <QuickAction icon={<Grid2X2 size={24} />} label={locale === "fr" ? "Assistance" : "Support"} tone="gray" onClick={() => onNavigate("support")} />
      </div>
      <section className={styles.homeSections}>
        <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>À PORTÉE DE MAIN</span><h2>{copy.recentTransfers}</h2></div><button className={styles.textButton} type="button" onClick={() => onNavigate("history")}>{copy.seeAll}<ArrowRight size={15} /></button></div>
        <div className={styles.mobileSectionTitle}>
          <h2>{locale === "fr" ? "Dernières opérations" : "Recent activity"}</h2>
          <button type="button" onClick={() => onNavigate("history")}>{locale === "fr" ? "Tout voir" : "See all"} <ChevronRight size={16} /></button>
        </div>
        <div className={styles.homeTransferList}>
          {visibleTransfers.slice(0, 3).map((transfer) => <button key={transfer.id} className={styles.homeTransfer} type="button" onClick={() => { setSelectedReceipt(transfer); onNavigate("history"); }}>
            <span className={styles.avatar}>{transfer.recipient.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span>
            <span className={styles.homeTransferName}><strong>{transfer.recipient}</strong><small>{transfer.country} · {new Date(transfer.date).toLocaleDateString(localeTag, { day: "numeric", month: "long" })}</small></span>
            <span className={styles.homeTransferAmount}>− {money(transfer.sendAmount, transfer.sendCurrency, localeTag)}<small>{statusLabel(transfer.status)}</small></span>
            <ChevronRight size={17} />
          </button>)}
          {visibleTransfers.length === 0 ? <EmptyState title="Votre première histoire commence ici." action={() => onNavigate("send")} actionText={copy.sendMoney} /> : null}
        </div>
      </section>
      </div>
      {showQrCode ? (
        <div className={styles.qrDialogBackdrop} role="presentation" onClick={() => setShowQrCode(false)}>
          <section className={styles.qrDialog} role="dialog" aria-modal="true" aria-labelledby="qr-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className={styles.qrDialogClose} onClick={() => setShowQrCode(false)} aria-label="Fermer le code QR"><X size={19} /></button>
            <span className={styles.qrDialogIcon}><QrCode size={23} /></span>
            <h2 id="qr-title">Recevoir avec mon code</h2>
            <p>Montrez ce code à la personne qui vous envoie de l’argent.</p>
            {clientQrDataUrl ? <span className={styles.qrDialogActual} role="img" aria-label="QR code du compte bénéficiaire" style={{ backgroundImage: `url("${clientQrDataUrl}")` }} /> : (
              <span className={styles.qrDialogPattern} aria-hidden="true">
                {qrPattern.flatMap((row, rowIndex) => [...row].map((cell, columnIndex) => (
                  <i className={cell === "1" ? styles.qrPixel : ""} key={`${rowIndex}-${columnIndex}`} />
                )))}
              </span>
            )}
            {clientQrError ? <p className={styles.fieldError} role="alert">{clientQrError}</p> : null}
            <strong>{demoClientAccount.name.toLocaleUpperCase(localeTag)}</strong>
            <small>Code à scanner ou saisir chez l’agent : {demoClientAccount.code}</small>
          </section>
        </div>
      ) : null}
    </div>
  );
}

const qrPattern = [
  "11111110010111111",
  "10000010101100001",
  "10111010110101101",
  "10111010000101101",
  "10111010111101101",
  "10000010010100001",
  "11111110101011111",
  "00000000110100000",
  "11010110101110101",
  "00101101010001110",
  "11100011101101001",
  "01011000110111100",
  "11111110101100101",
  "10000010011111010",
  "10111010100001111",
  "10000010111010010",
  "11111110100111101",
];

function QuickAction({
  icon,
  label,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  tone: "blue" | "yellow" | "cyan" | "pink" | "green" | "purple" | "sand" | "gray";
  onClick: () => void;
}) {
  return (
    <button className={styles.quickAction} type="button" onClick={onClick}>
      <span className={`${styles.quickActionIcon} ${styles[`tone_${tone}`]}`}>{icon}</span>
      <strong>{label}</strong>
    </button>
  );
}

function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <header className={styles.pageIntro}><span className={styles.eyebrow}>{eyebrow}</span><h1>{title}</h1><p>{description}</p></header>;
}

function SummaryRow({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return <div className={`${styles.summaryRow} ${prominent ? styles.summaryProminent : ""}`}><span>{label}</span><strong>{value}</strong></div>;
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className={styles.metricCard}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function OperationStatus({ status }: { status: OperationRecord["status"] }) {
  return <span className={`${styles.operationStatus} ${styles[`operationStatus_${status}`]}`}>{operationStatusLabel(status)}</span>;
}

function operationStatusLabel(status: OperationRecord["status"]) {
  return {
    awaiting_payout: "À payer",
    paid: "Payé",
    cancelled: "Annulé",
  }[status];
}

function isWithinDateRange(
  value: string,
  range: "today" | "week" | "month" | "custom",
  customStart: string,
  customEnd: string,
) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "today") return date >= start;
  if (range === "week") {
    const daysSinceMonday = (now.getDay() + 6) % 7;
    start.setDate(start.getDate() - daysSinceMonday);
    return date >= start;
  }
  if (range === "month") {
    start.setDate(1);
    return date >= start;
  }
  if (customStart && date < new Date(`${customStart}T00:00:00`)) return false;
  if (customEnd && date > new Date(`${customEnd}T23:59:59.999`)) return false;
  return true;
}

function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function EmptyState({ title, action, actionText }: { title: string; action: () => void; actionText: string }) {
  return <div className={styles.emptyState}><span className={styles.emptyIcon}><Sparkles size={20} /></span><h3>{title}</h3><button className={styles.textButton} type="button" onClick={action}>{actionText}<ArrowRight size={15} /></button></div>;
}

function TimelineItem({ title, detail, complete }: { title: string; detail: string; complete: boolean }) {
  return <div className={`${styles.timelineItem} ${complete ? styles.timelineComplete : ""}`}><span>{complete ? <Check size={13} /> : null}</span><div><strong>{title}</strong><small>{detail}</small></div></div>;
}

function Preference({ icon, title, detail, action, onClick }: { icon: React.ReactNode; title: string; detail: string; action: string; onClick: () => void }) {
  return <article className={styles.preference}><span className={styles.preferenceIcon}>{icon}</span><div><strong>{title}</strong><small>{detail}</small></div><button type="button" onClick={onClick}>{action}<ChevronRight size={15} /></button></article>;
}

function Notification({ icon, title, detail, date }: { icon: React.ReactNode; title: string; detail: string; date: string }) {
  return <article className={styles.notification}><span className={styles.notificationIcon}>{icon}</span><div><strong>{title}</strong><p>{detail}</p><small>{date}</small></div><span className={styles.notificationDot} /></article>;
}

function statusLabel(status: TransferRecord["status"]) {
  return {
    processing: "En cours",
    paid: "Effectué",
    failed: "Échoué",
    refunded: "Remboursé",
  }[status];
}
