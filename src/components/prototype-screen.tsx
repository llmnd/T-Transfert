"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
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
import tariffData from "../../spec/data/tariffs.json";
import type { Locale, ScreenId, TransferRecord } from "@/lib/types";
import styles from "@/styles/prototype.module.css";

interface PrototypeScreenProps {
  screen: ScreenId;
  locale: Locale;
  transfers: TransferRecord[];
  onTransfersChange: (transfers: TransferRecord[]) => void;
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
  const [withdrawalCode, setWithdrawalCode] = useState("");
  const [withdrawalStatus, setWithdrawalStatus] = useState("");
  const [newFee, setNewFee] = useState("5000");
  const [feeStatus, setFeeStatus] = useState("Aucune modification en attente.");
  const [makerChecked, setMakerChecked] = useState(false);
  const [securityNotice, setSecurityNotice] = useState("");
  const [balanceHidden, setBalanceHidden] = useState(true);
  const [showQrCode, setShowQrCode] = useState(false);

  const numericAmount = Number(amount);
  const selectedTariff = tariffData.tiers.find((item) => item.amount === numericAmount);
  const serviceFee = selectedTariff?.serviceFee ?? (numericAmount > 0 ? Math.round(numericAmount * tariffData.serviceFeeRate) : 0);
  const waveFee = selectedTariff?.waveFee ?? null;
  const totalFees = serviceFee + (waveFee ?? 0);
  const receive = numericAmount > 0 ? numericAmount : 0;
  const localeTag = locale === "fr" ? "fr-FR" : "en-GB";

  const visibleTransfers = useMemo(
    () => simulatedState === "empty" ? [] : transfers,
    [simulatedState, transfers],
  );

  function createTransfer() {
    if (!selectedTariff) {
      setSendError("Ce montant n’apparaît pas dans la grille tarifaire. Consultez l’onglet Tarifs.");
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
        <PageIntro
          eyebrow="T TRANSFERT · TCHAD · FCFA"
          title="La grille tarifaire."
          description="Les frais d’envoi et les frais Wave, présentés clairement avant chaque transfert."
        />
        <section className={styles.tariffPanel}>
          <div className={styles.tariffBanner}>
            <div className={styles.tariffBrand}><BrandMark /><span><strong>T TRANSFERT</strong><small>TRANSFERTS AU TCHAD</small></span><ChadFlag /></div>
            <div><span>GRILLE TARIFAIRE</span><strong>Simple. Claire. Sans surprise.</strong></div>
          </div>
          <div className={styles.tariffTableWrap}>
            <table className={styles.tariffTable}>
              <thead><tr><th>Montant envoyé (FCFA)</th><th>Frais d’envoi · 7 %</th><th>Frais Wave</th></tr></thead>
              <tbody>{tariffData.tiers.map((tier) => (
                <tr key={tier.amount}>
                  <td>{money(tier.amount, "XAF", localeTag)}</td>
                  <td>{money(tier.serviceFee, "XAF", localeTag)}</td>
                  <td>{tier.waveFee === null ? (tier.wavePayment ?? "—") : money(tier.waveFee, "XAF", localeTag)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className={styles.tariffNote}>{tariffData.note}</p>
          <button className={styles.primaryButton} type="button" onClick={() => onNavigate("send")}>Simuler un transfert <ArrowRight size={16} /></button>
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
                  if (selectedTariff) setSendStep("recipient");
                  else setSendError("Ce montant n’apparaît pas dans la grille tarifaire. Consultez l’onglet Tarifs.");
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
                  <SummaryRow label="Frais d’envoi · 7 %" value={money(serviceFee, "XAF", localeTag)} />
                  <SummaryRow label="Frais Wave" value={waveFee === null ? "Paiement en espèces" : money(waveFee, "XAF", localeTag)} />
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
            <div className={styles.quoteDetail}><span>Frais d’envoi · 7 %</span><strong>{money(serviceFee, "XAF", localeTag)}</strong></div>
            <div className={styles.quoteDetail}><span>Frais Wave</span><strong>{waveFee === null ? "Espèces" : money(waveFee, "XAF", localeTag)}</strong></div>
            <div className={styles.quoteDetail}><span>Total à régler</span><strong>{money(numericAmount + totalFees, "XAF", localeTag)}</strong></div>
            <p className={styles.quoteFoot}><ShieldCheck size={16} /> Tarifs en FCFA · grille fournie par T Transfert.</p>
          </aside>
        </div>
      </div>
    );
  }

  if (screen === "history") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="VOTRE ACTIVITÉ" title={selectedReceipt ? "Votre reçu." : "Chaque envoi, suivi."} description="Retrouvez vos transferts et gardez une trace de chaque moment partagé." />
        {selectedReceipt ? (
          <div className={styles.receiptPaper}>
            <div className={styles.receiptTop}><BrandMark /><span>T TRANSFERT<br /><small>REÇU ÉLECTRONIQUE</small></span><ChadFlag /></div>
            <h2>Transfert confirmé</h2><p>Votre transfert est pris en charge.</p>
            <div className={styles.receiptTotal}>{money(selectedReceipt.sendAmount, selectedReceipt.sendCurrency, localeTag)}</div>
            <div className={styles.reviewSummary}>
              <SummaryRow label="Référence" value={selectedReceipt.receiptNumber} />
              <SummaryRow label="Envoyé à" value={selectedReceipt.recipient} />
              <SummaryRow label="Destination" value={selectedReceipt.country} />
              <SummaryRow label="Montant reçu" value={money(selectedReceipt.receiveAmount, selectedReceipt.currency, localeTag)} />
              <SummaryRow label="Statut" value={statusLabel(selectedReceipt.status)} />
              <SummaryRow label="Date" value={new Date(selectedReceipt.date).toLocaleString(localeTag)} />
            </div>
            <div className={styles.buttonRow}><button className={styles.textButton} type="button" onClick={() => setSelectedReceipt(null)}>Retour à l’historique</button><button className={styles.primaryButton} type="button" onClick={() => window.print()}><Download size={16} /> Enregistrer le reçu</button></div>
          </div>
        ) : (
          <div className={styles.listCard}>
            <div className={styles.listHead}><span>BÉNÉFICIAIRE</span><span>DATE</span><span>MONTANT</span><span>STATUT</span><span /></div>
            {visibleTransfers.length ? visibleTransfers.map((transfer) => (
              <button className={styles.transferRow} key={transfer.id} type="button" onClick={() => setSelectedReceipt(transfer)}>
                <span className={styles.recipientCell}><span className={styles.avatar}>{transfer.recipient.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span><strong>{transfer.recipient}</strong><small>{transfer.country} · {transfer.id}</small></span></span>
                <span>{new Date(transfer.date).toLocaleDateString(localeTag, { day: "numeric", month: "short" })}</span>
                <span>{money(transfer.sendAmount, transfer.sendCurrency, localeTag)}</span>
                <span className={`${styles.statusTag} ${styles[`status_${transfer.status}`]}`}>{statusLabel(transfer.status)}</span>
                <ChevronRight size={17} />
              </button>
            )) : <EmptyState title="Aucun transfert pour le moment" action={() => onNavigate("send")} actionText="Envoyer de l’argent" />}
          </div>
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

  if (screen === "agent") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="ESPACE PARTENAIRE" title="Un accueil, tout simplement." description="Confirmez un retrait et accompagnez votre client en quelques instants." />
        <section className={styles.agentCard}>
          <span className={styles.fieldLabel}>CONFIRMER UN RETRAIT</span>
          <label className={styles.formField}>Code de retrait<input inputMode="numeric" maxLength={6} value={withdrawalCode} onChange={(event) => setWithdrawalCode(event.target.value.replace(/\D/g, ""))} placeholder="Ex. 482 091" /></label>
          <button className={styles.primaryButton} type="button" onClick={() => setWithdrawalStatus(withdrawalCode === "482091" ? "Transfert de 2 604 FCFA confirmé pour Amina Mahamat." : "Code non trouvé. Code de démonstration : 482091.")}>Vérifier le code <ArrowRight size={16} /></button>
          {withdrawalStatus ? <p className={withdrawalStatus.startsWith("Transfert") ? styles.successMessage : styles.fieldError} role="status">{withdrawalStatus}</p> : null}
          <p className={styles.simulationNote}>Retraits simulés — aucun paiement en espèces n’a lieu.</p>
        </section>
      </div>
    );
  }

  if (screen === "admin") {
    return (
      <div className={styles.pageWrap}>
        <PageIntro eyebrow="ESPACE ADMINISTRATEUR" title="Les règles, en confiance." description="Paramètres métier de démonstration — distincts du Centre de documentation." />
        <div className={styles.adminGrid}>
          <section className={styles.adminCard}><span className={styles.fieldLabel}>FRAIS DE TRANSFERT · FCFA</span><label className={styles.formField}>Nouveau montant fixe<input type="number" min="0" step="500" value={newFee} onChange={(event) => setNewFee(event.target.value)} /></label><div className={styles.approval}><span>01</span><p>Maker<br /><small>Proposition préparée</small></p><Check size={16} /></div><div className={styles.approval}><span>02</span><p>Checker<br /><small>Approbation indépendante requise</small></p><button type="button" onClick={() => setMakerChecked((value) => !value)} aria-pressed={makerChecked}>{makerChecked ? "Sélectionné" : "Me désigner"}</button></div><button className={styles.primaryButton} type="button" onClick={() => setFeeStatus(makerChecked ? `Proposition de ${money(Number(newFee), "XAF", localeTag)} enregistrée. En attente d’un checker indépendant.` : "Un maker et un checker distincts sont requis.")}>Proposer la modification <ArrowRight size={16} /></button><p className={styles.simulationNote} role="status">{feeStatus}</p></section>
          <section className={styles.adminCard}><span className={styles.fieldLabel}>PARAMÈTRES MÉTIER SIMULÉS</span><SummaryRow label="Plafond quotidien" value="3 000 000 FCFA" /><SummaryRow label="Frais d’envoi" value="7 %" /><SummaryRow label="Monnaie" value="FCFA (XAF)" /><SummaryRow label="Statut opérateurs" value="Simulation active" /><div className={styles.auditNote}><ShieldCheck size={18} /> Toute modification réelle nécessiterait validation, autorisation et journal d’audit côté serveur.</div></section>
        </div>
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
            {balanceHidden ? <span className={styles.balanceDots} aria-label="Solde masqué">••••••••</span> : money(2450800, "XAF", localeTag)}
          </strong>
          <small>Compte principal · FCFA</small>
        </div>
        <button className={styles.mobileQrCard} type="button" onClick={() => setShowQrCode(true)}>
          <span className={styles.qrTile} aria-hidden="true">
            <span className={styles.qrPattern}>
              {qrPattern.flatMap((row, rowIndex) => [...row].map((cell, columnIndex) => (
                <i className={cell === "1" ? styles.qrPixel : ""} key={`${rowIndex}-${columnIndex}`} />
              )))}
            </span>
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
        <QuickAction icon={<Banknote size={25} />} label={locale === "fr" ? "Retrait" : "Cash out"} tone="yellow" onClick={() => onNavigate("agent")} />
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
            <span className={styles.qrDialogPattern} aria-hidden="true">
              {qrPattern.flatMap((row, rowIndex) => [...row].map((cell, columnIndex) => (
                <i className={cell === "1" ? styles.qrPixel : ""} key={`${rowIndex}-${columnIndex}`} />
              )))}
            </span>
            <strong>AMIRA BENALI</strong>
            <small>Code illustratif — non scannable dans cette maquette.</small>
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
