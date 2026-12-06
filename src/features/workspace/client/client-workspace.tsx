"use client";

import { countryName, currencyForCountry, formatAmount, formatCents, type ClientPage, type CurrencyCode, type FeeRule, type Theme, type TransferOperation, type WorkspacePage, type WorkspaceUser } from "@/features/workspace/core";
import { ThemeToggle } from "@/features/workspace/ui";
import { ClientTransferHistory } from "@/features/workspace/client/client-transfer-history";
import { ReceiptDownloadButton } from "@/features/workspace/transfers/transfer-components";
import { useEffect, useState } from "react";
import Image from "next/image";
import { ArrowLeftRight, ArrowRight, BadgePercent, ChevronRight, Clock3, Eye, EyeOff, Globe2, Home, LogOut, QrCode, Settings, ShieldCheck } from "lucide-react";
import QRCode from "qrcode";
import { type Locale } from "@/lib/types";
import styles from "@/features/workspace/styles";

type Country = FeeRule["source_country"];

function Flag({ country }: { country: Country }) {
  return (
    <span
      aria-hidden="true"
      className={`${styles.cxFlag} ${country === "TD" ? styles.chadFlag : styles.senegalFlag}`}
    />
  );
}

export function ClientWorkspace({
  feeRules,
  locale,
  loading,
  online,
  onToggleTheme,
  onNavigate,
  onOpenProfile,
  onSignOut,
  operations,
  page,
  pendingByCurrency,
  theme,
  user,
}: {
  feeRules: FeeRule[];
  locale: Locale;
  loading: boolean;
  online: boolean;
  onToggleTheme: () => void;
  onNavigate: (page: ClientPage) => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  operations: TransferOperation[];
  page: WorkspacePage;
  pendingByCurrency: Record<CurrencyCode, bigint>;
  theme: Theme;
  user: WorkspaceUser;
}) {
  const [selectedReceiptId, setSelectedReceiptId] = useState("");
  const [generatedQr, setGeneratedQr] = useState<{ reference: string; dataUrl: string } | null>(null);
  const [qrErrorReference, setQrErrorReference] = useState("");
  const [showPendingAmounts, setShowPendingAmounts] = useState(false);
  const pendingOperations = operations.filter(
    (operation) => operation.status === "awaiting_payout" && operation.direction !== "sent",
  );
  const totalPendingCents = pendingByCurrency.XAF + pendingByCurrency.XOF;
  const activeReceipt = pendingOperations.find((operation) => operation.id === selectedReceiptId) ?? pendingOperations[0];
  const qrReference = activeReceipt?.qr_reference ?? "";
  const navigation = [
    { id: "overview", label: "Accueil", icon: Home },
    { id: "transfers", label: "Historique", icon: Clock3 },
    { id: "pricing", label: "Tarifs", icon: BadgePercent },
    { id: "security", label: "Sécurité", icon: ShieldCheck },
  ] as const;
  const pageTitles: Partial<Record<WorkspacePage, string>> = {
    overview: "Accueil",
    transfers: "Historique des transferts",
    pricing: "Tarifs",
    security: "Sécurité du compte",
  };

  useEffect(() => {
    if (!qrReference) return;
    let active = true;
    QRCode.toDataURL(qrReference, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 336,
    })
      .then((dataUrl) => {
        if (active) setGeneratedQr({ reference: qrReference, dataUrl });
      })
      .catch(() => {
        if (active) setQrErrorReference(qrReference);
      });
    return () => {
      active = false;
    };
  }, [qrReference]);

  function navigateTo(nextPage: ClientPage) {
    onNavigate(nextPage);
  }

  function showReceipt(operation: TransferOperation) {
    setSelectedReceiptId(operation.id);
    onNavigate("overview");
  }

  function scrollToReceipt() {
    document.getElementById("client-receipt-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  const firstName = user.full_name.trim().split(/\s+/)[0] ?? "";
  const pendingCount = pendingOperations.length;
  const pendingLabel = pendingCount === 0
    ? "Aucun transfert à retirer"
    : pendingCount === 1 ? "1 transfert à retirer" : `${pendingCount} transferts à retirer`;

  return (
    <main className={styles.cxShell}>
      <aside className={styles.cxRail}>
        <div className={styles.cxBrand}>
          <span className={styles.cxSeal}>T</span>
          <span className={styles.cxBrandText}>
            <strong>T Transfert</strong>
            <span className={styles.cxBrandRoute}>
              <Flag country="SN" /> Sénégal <ArrowLeftRight size={11} /> <Flag country="TD" /> Tchad
            </span>
          </span>
        </div>

        <div className={styles.cxProfile}>
          <span className={styles.cxAvatar}>{initials}</span>
          <span className={styles.cxProfileText}>
            <strong>{user.full_name}</strong>
            <small>Compte client</small>
          </span>
        </div>

        <nav aria-label="Navigation du compte client" className={styles.cxMenu}>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-current={page === item.id ? "page" : undefined}
                className={page === item.id ? styles.cxMenuActive : ""}
                key={item.id}
                onClick={() => navigateTo(item.id)}
                type="button"
              >
                <Icon size={18} /> {item.label}
              </button>
            );
          })}
        </nav>

        <div className={styles.cxAside}>
          <ShieldCheck size={17} />
          <p>Les transferts envoyés ou reçus avec le numéro {user.phone} apparaissent dans votre historique.</p>
        </div>
        <button className={styles.cxSignOut} onClick={onSignOut} type="button">
          <LogOut size={16} /> Déconnexion
        </button>
      </aside>

      <section className={styles.cxMain}>
        {!online ? (
          <div className={styles.offlineBanner} role="status">
            Vous êtes hors ligne. Les reçus déjà affichés restent accessibles; les nouvelles recherches attendront le retour du réseau.
          </div>
        ) : null}

        <header className={styles.cxMobileBar}>
          <ThemeToggle locale={locale} onToggle={onToggleTheme} theme={theme} />
          <span className={styles.cxMobileBrand}>
            <span className={styles.cxSeal}>T</span>
            <strong>T Transfert</strong>
          </span>
          <button
            aria-label="Paramètres de sécurité"
            className={styles.cxMobileSettings}
            onClick={() => onNavigate("security")}
            type="button"
          >
            <Settings size={22} />
          </button>
        </header>

        <header className={styles.cxTopbar}>
          <div className={styles.cxCrumb}>
            <span>Votre espace</span><ChevronRight size={15} /><strong>{pageTitles[page] ?? "Accueil"}</strong>
          </div>
          <div className={styles.cxTopbarMeta}>
            <span className={styles.cxLang}><Globe2 size={16} /> FR</span>
            <span className={styles.cxBadge}>Client</span>
            <ThemeToggle locale={locale} onToggle={onToggleTheme} theme={theme} />
          </div>
        </header>

        <div className={styles.cxContent}>
          {loading ? <p className={styles.loading}>Chargement des données sécurisées…</p> : null}

          {page === "overview" ? (
            <div className={styles.cxDashboard}>
              <section className={styles.cxHero}>
                <div className={styles.cxHeroTop}>
                  <p className={styles.cxHeroGreeting}>Bonjour {firstName}</p>
                  <span aria-label="Trajet entre le Sénégal et le Tchad" className={styles.cxCorridor} role="img">
                    <Flag country="SN" />
                    <ArrowLeftRight size={14} />
                    <Flag country="TD" />
                  </span>
                </div>
                <h1 className={styles.cxHeroTitle}>Retraits en attente</h1>
                <div className={styles.cxHeroAmount}>
                  <strong>{showPendingAmounts ? formatCents(totalPendingCents, "FCFA") : "••••••"}</strong>
                  <button
                    aria-label={showPendingAmounts ? "Masquer les montants" : "Afficher les montants"}
                    aria-pressed={showPendingAmounts}
                    className={styles.cxEye}
                    onClick={() => setShowPendingAmounts((visible) => !visible)}
                    type="button"
                  >
                    {showPendingAmounts ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <p className={styles.cxHeroCount}>{pendingLabel}</p>
                {pendingCount > 1 ? (
                  <p className={styles.cxTicketNote}>
                    Le total regroupe ces transferts. Chaque reçu correspond à un retrait
                    séparé : présentez un QR à la fois.
                  </p>
                ) : null}
              </section>

              {activeReceipt ? (
                <div className={styles.cxTicketWrap} id="client-receipt-card">
                  <section className={styles.cxTicket}>
                    <div className={styles.cxTicketStub}>
                      <div className={styles.cxQrTile}>
                        {activeReceipt.qr_reference ? (
                          generatedQr?.reference === activeReceipt.qr_reference ? (
                            <Image
                              alt={`QR du reçu ${activeReceipt.receipt_number}`}
                              height={168}
                              src={generatedQr.dataUrl}
                              unoptimized
                              width={168}
                            />
                          ) : qrErrorReference === activeReceipt.qr_reference ? (
                            <div className={styles.cxQrState}><QrCode size={28} /><span>QR indisponible</span></div>
                          ) : (
                            <div className={styles.cxQrState}><QrCode size={28} /><span>Préparation du QR…</span></div>
                          )
                        ) : (
                          <div className={styles.cxQrState}><QrCode size={28} /><span>QR indisponible</span></div>
                        )}
                      </div>
                      <span className={styles.cxStubCaption}>À scanner au point de retrait</span>
                    </div>

                    <div className={styles.cxTicketBody}>
                      <h2>Présentez ce reçu au point de retrait.</h2>
                      <dl className={styles.cxFacts}>
                        <div className={styles.cxFactWide}>
                          <dt>À retirer</dt>
                          <dd className={styles.cxFactAmount}>
                            {formatAmount(activeReceipt.amount_to_receive, activeReceipt.destination_currency)}
                          </dd>
                        </div>
                        <div>
                          <dt>Point de retrait</dt>
                          <dd>{activeReceipt.destination_point.name} · {activeReceipt.destination_point.city}</dd>
                        </div>
                        <div>
                          <dt>Référence</dt>
                          <dd>{activeReceipt.receipt_number}</dd>
                        </div>
                      </dl>
                      <p className={styles.cxTicketNote}>Pièce d’identité obligatoire au retrait. Ce QR ne la remplace pas.</p>
                      <div className={styles.cxTicketActions}>
                        <ReceiptDownloadButton
                          endpoint={`/api/client/transfers/${encodeURIComponent(activeReceipt.id)}/receipt`}
                          label="Télécharger le reçu"
                        />
                        <button className={styles.cxGhostButton} onClick={() => navigateTo("transfers")} type="button">
                          Voir l’historique <ArrowRight size={15} />
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              ) : (
                <section className={styles.cxEmpty}>
                  <span className={styles.cxEmptyIcon}><QrCode size={26} /></span>
                  <h2>Aucun retrait en attente.</h2>
                  <p>Vos transferts et reçus apparaîtront ici dès qu’un envoi vous sera destiné.</p>
                  <button className={styles.cxSoftButton} onClick={() => navigateTo("transfers")} type="button">
                    Voir l’historique <ArrowRight size={15} />
                  </button>
                </section>
              )}

              <div className={styles.cxShortcuts}>
                <button onClick={scrollToReceipt} type="button">
                  <span className={styles.cxShortcutIcon}><QrCode size={20} /></span>
                  <strong>Mon reçu</strong><small>Afficher le QR</small>
                </button>
                <button onClick={() => navigateTo("transfers")} type="button">
                  <span className={styles.cxShortcutIcon}><Clock3 size={20} /></span>
                  <strong>Transferts</strong><small>Voir l’historique</small>
                </button>
                <button onClick={() => onNavigate("pricing")} type="button">
                  <span className={styles.cxShortcutIcon}><BadgePercent size={20} /></span>
                  <strong>Tarifs</strong><small>Consulter les frais</small>
                </button>
                <button onClick={() => onNavigate("security")} type="button">
                  <span className={styles.cxShortcutIcon}><ShieldCheck size={20} /></span>
                  <strong>Sécurité</strong><small>Conseils du compte</small>
                </button>
              </div>

              {pendingOperations.length > 1 ? (
                <section className={styles.cxPanel}>
                  <div className={styles.cxPanelHead}>
                    <div><h2>Autres retraits en attente</h2><p>Choisissez le reçu à présenter.</p></div>
                    <button className={styles.cxSoftButton} onClick={() => navigateTo("transfers")} type="button">
                      Tout voir <ArrowRight size={15} />
                    </button>
                  </div>
                  <div className={styles.cxChips}>
                    {pendingOperations.slice(0, 5).map((operation) => (
                      <button
                        aria-pressed={activeReceipt?.id === operation.id}
                        className={activeReceipt?.id === operation.id ? styles.cxChipActive : ""}
                        key={operation.id}
                        onClick={() => setSelectedReceiptId(operation.id)}
                        type="button"
                      >
                        <span>{operation.receipt_number}</span>
                        <strong>{formatAmount(operation.amount_to_receive, operation.destination_currency)}</strong>
                        <small>{operation.destination_point.city}</small>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}

          {page === "transfers" ? (
            <ClientTransferHistory onShowReceipt={showReceipt} />
          ) : null}

          {page === "pricing" ? (
            <section className={styles.cxPanel}>
              <div className={styles.cxPanelHead}>
                <div>
                  <h1>Tarifs</h1>
                  <p>
                    L’expéditeur règle les frais au dépôt ou les laisse déduire à destination. Sur le trajet Tchad → Sénégal,
                    un retrait Wave ajoute 1 % déduit du montant remis; le paiement Wave est effectué hors de l’application.
                  </p>
                </div>
              </div>
              {feeRules.length ? (
                <div className={styles.cxRates}>
                  {feeRules.map((rule) => (
                    <article className={styles.cxRate} key={`${rule.source_country}-${rule.destination_country}`}>
                      <p className={styles.cxRateRoute}>
                        <Flag country={rule.source_country} />
                        {countryName(rule.source_country)}
                        <ArrowRight size={14} />
                        <Flag country={rule.destination_country} />
                        {countryName(rule.destination_country)}
                      </p>
                      <p className={styles.cxRatePercent}>{rule.fee_percent}<span>%</span></p>
                      <p className={styles.cxRateCaption}>de frais, réglés au dépôt ou déduits à destination</p>
                      <ul className={styles.cxRateList}>
                        <li>
                          {rule.exchange_rate
                            ? `1 ${currencyForCountry(rule.source_country)} = ${rule.exchange_rate} ${currencyForCountry(rule.destination_country)}`
                            : "Taux de change non configuré"}
                        </li>
                        {rule.source_country === "TD" && rule.destination_country === "SN" ? (
                          <li>Retrait Wave : supplément de 1 % déduit du montant remis</li>
                        ) : null}
                      </ul>
                    </article>
                  ))}
                </div>
              ) : <p className={styles.muted}>Les tarifs ne sont pas encore configurés.</p>}
            </section>
          ) : null}

          {page === "security" ? (
            <section className={styles.cxPanel}>
              <div className={styles.cxPanelHead}>
                <div>
                  <h1>Sécurité</h1>
                  <p>Les bons réflexes pour protéger votre compte et vos retraits.</p>
                </div>
              </div>
              <div className={styles.cxAccount}>
                <span className={styles.cxAccountIcon}><ShieldCheck size={22} /></span>
                <div><strong>{user.full_name}</strong><p>{user.phone}</p></div>
              </div>
              <button
                className={styles.secondaryButton}
                onClick={onOpenProfile}
                type="button"
              >
                Modifier mon profil
              </button>
              <div className={styles.cxGuide}>
                <h2>Au moment du retrait</h2>
                <ul>
                  <li>Présentez votre pièce d’identité à l’agent. Le QR affiche une référence de reçu et ne remplace pas le contrôle d’identité.</li>
                  <li>Les montants de l’accueil réunissent XAF et XOF à parité 1:1. Ils sont estimatifs; pour un retrait Wave, 1 % est déduit du montant remis.</li>
                  <li>Les comptes clients créés manuellement pour les tests ne sont pas vérifiés par SMS. Ne partagez pas votre reçu avec une personne inconnue.</li>
                </ul>
              </div>
              <button className={styles.cxSignOutInline} onClick={onSignOut} type="button">
                <LogOut size={16} /> Se déconnecter
              </button>
            </section>
          ) : null}
        </div>

        <nav aria-label="Navigation principale du compte" className={styles.cxTabs}>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-current={page === item.id ? "page" : undefined}
                className={page === item.id ? styles.cxTabActive : ""}
                key={item.id}
                onClick={() => onNavigate(item.id)}
                type="button"
              >
                <Icon size={21} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </section>
    </main>
  );
}