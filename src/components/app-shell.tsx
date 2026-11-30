"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Banknote,
  Bell,
  BookOpen,
  Check,
  ClipboardCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  FileText,
  Globe2,
  Headset,
  Home,
  LockKeyhole,
  LogOut,
  Menu,
  MoreHorizontal,
  Settings,
  ShieldCheck,
  Smartphone,
  UserRound,
  X,
} from "lucide-react";
import { DocumentationCenter } from "@/components/documentation-center";
import { BrandMark, ChadFlag } from "@/components/brand-logo";
import { PrototypeScreen } from "@/components/prototype-screen";
import { getCopy, localized } from "@/lib/i18n";
import { initialTransfers, isTransferRecord } from "@/lib/mock-data";
import { requirements } from "@/lib/spec-data";
import type {
  DemoState,
  DemoActor,
  DisplayMode,
  DocTab,
  Locale,
  ScreenId,
  TransferRecord,
} from "@/lib/types";
import type { CopyKey } from "@/lib/i18n";
import styles from "@/styles/app-shell.module.css";

interface AppShellProps {
  initialLocale: Locale;
}

const navigation: { id: ScreenId; icon: typeof Home; labelKey: CopyKey }[] = [
  { id: "home", icon: Home, labelKey: "navHome" },
  { id: "send", icon: ArrowUpRight, labelKey: "navSend" },
  { id: "history", icon: Clock3, labelKey: "navHistory" },
  { id: "tariffs", icon: Banknote, labelKey: "navTariffs" },
  { id: "notifications", icon: Bell, labelKey: "navNotifications" },
  { id: "security", icon: ShieldCheck, labelKey: "navSecurity" },
  { id: "support", icon: CircleHelp, labelKey: "navSupport" },
];

const demoActors: { id: DemoActor; name: string; labelKey: CopyKey; screen: ScreenId }[] = [
  { id: "client", name: "Amira Benali", labelKey: "roleClient", screen: "home" },
  { id: "agent", name: "Mahamat Saleh", labelKey: "roleAgent", screen: "agent" },
  { id: "admin", name: "Amina Mahamat", labelKey: "roleAdmin", screen: "admin" },
  { id: "support", name: "Mariam Youssouf", labelKey: "roleSupport", screen: "supportDesk" },
  { id: "compliance", name: "Fatimé Ali", labelKey: "roleCompliance", screen: "compliance" },
];

export function AppShell({ initialLocale }: AppShellProps) {
  const router = useRouter();
  const copy = getCopy(initialLocale);
  const [locale, setLocale] = useState(initialLocale);
  const [screen, setScreen] = useState<ScreenId>("home");
  const [activeActor, setActiveActor] = useState<DemoActor>("client");
  const [actorMenuOpen, setActorMenuOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("prototype");
  const [demoState, setDemoState] = useState<DemoState>("normal");
  const [docsOpen, setDocsOpen] = useState(false);
  const [docTab, setDocTab] = useState<DocTab>("settings");
  const [transfers, setTransfers] = useState<TransferRecord[]>(initialTransfers);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pwaError, setPwaError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("t-transfert-mock-transfers");
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.every(isTransferRecord)) {
            setTransfers(parsed);
          } else {
            window.localStorage.removeItem("t-transfert-mock-transfers");
            setPwaError("Les données de démonstration enregistrées étaient invalides et ont été réinitialisées.");
          }
        }
      } catch (error) {
        setPwaError(error instanceof Error ? `Lecture des données locales impossible : ${error.message}` : "Lecture des données locales impossible.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      setPwaError(error instanceof Error ? `Installation hors-ligne indisponible : ${error.message}` : "Installation hors-ligne indisponible.");
    });
  }, []);

  function navigate(target: ScreenId) {
    setActorMenuOpen(false);
    if (target === "documentation") {
      setDocsOpen(true);
      setDocTab("requirements");
      return;
    }
    setScreen(target);
    setMobileMenuOpen(false);
  }

  function changeLocale(nextLocale: Locale) {
    setLocale(nextLocale);
    router.push(`/${nextLocale}`);
  }

  function selectActor(actor: (typeof demoActors)[number]) {
    setActiveActor(actor.id);
    navigate(actor.screen);
  }

  function resetMockData() {
    setTransfers(initialTransfers);
    try {
      window.localStorage.removeItem("t-transfert-mock-transfers");
    } catch (error) {
      setPwaError(error instanceof Error ? `Réinitialisation impossible : ${error.message}` : "Réinitialisation impossible.");
    }
  }

  function updateTransfers(nextTransfers: TransferRecord[]) {
    setTransfers(nextTransfers);
    try {
      window.localStorage.setItem("t-transfert-mock-transfers", JSON.stringify(nextTransfers));
    } catch (error) {
      setPwaError(error instanceof Error ? `Sauvegarde locale impossible : ${error.message}` : "Sauvegarde locale impossible.");
    }
  }

  const copyForLocale = getCopy(locale);
  const activeRequirements = useMemo(
    () => requirements.filter((item) => item.screenIds.includes(screen)),
    [screen],
  );
  const localeName = locale === "fr" ? "Français" : "English";
  const activeProfile = demoActors.find((actor) => actor.id === activeActor) ?? demoActors[0];
  const activeScreenLabelKey: CopyKey = screen === "agent"
    ? "navAgent"
    : screen === "admin"
      ? "navAdmin"
      : screen === "supportDesk"
        ? "navSupportWorkspace"
        : screen === "compliance"
          ? "navCompliance"
          : navigation.find((item) => item.id === screen)?.labelKey ?? "navHome";

  if (docsOpen) {
    return (
      <DocumentationCenter
        locale={locale}
        initialTab={docTab}
        displayMode={displayMode}
        demoState={demoState}
        onClose={() => setDocsOpen(false)}
        onDisplayModeChange={(mode) => { setDisplayMode(mode); setDocsOpen(false); }}
        onLocaleChange={changeLocale}
        onDemoStateChange={setDemoState}
        onReset={resetMockData}
        onNavigate={(target) => { setDocsOpen(false); navigate(target); }}
      />
    );
  }

  if (displayMode === "requirements") {
    return (
      <DocumentationCenter
        locale={locale}
        initialTab="requirements"
        displayMode={displayMode}
        demoState={demoState}
        onClose={() => setDisplayMode("prototype")}
        onDisplayModeChange={setDisplayMode}
        onLocaleChange={changeLocale}
        onDemoStateChange={setDemoState}
        onReset={resetMockData}
        onNavigate={navigate}
      />
    );
  }

  return (
    <div className={styles.app} data-screen={screen}>
      <div className={styles.mobileHeader}>
        <button type="button" className={styles.iconButton} onClick={() => setMobileMenuOpen((open) => !open)} aria-label={mobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu"}>
          {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
        <Wordmark onClick={() => navigate("home")} />
        <button type="button" className={styles.iconButton} onClick={() => { setDocsOpen(true); setDocTab("settings"); }} aria-label={copy.documentation}><Settings size={19} /></button>
      </div>
      <aside className={`${styles.sidebar} ${mobileMenuOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.brandArea}><Wordmark onClick={() => navigate("home")} /><span className={styles.brandTag}>L’argent, en mouvement.</span></div>
        <div className={styles.profileSwitcher}>
          <button
            type="button"
            className={styles.profile}
            aria-expanded={actorMenuOpen}
            aria-haspopup="true"
            aria-label={`${activeProfile.name}, ${copyForLocale[activeProfile.labelKey]}. ${copyForLocale.switchProfile}`}
            onClick={() => setActorMenuOpen((open) => !open)}
          >
            <span className={styles.profileAvatar}>{activeProfile.name.charAt(0)}</span>
            <span className={styles.profileName}><strong>{activeProfile.name}</strong><small>{copyForLocale[activeProfile.labelKey]}</small></span>
            <MoreHorizontal size={17} />
          </button>
          {actorMenuOpen ? (
            <div className={styles.profileMenu} role="group" aria-label={copyForLocale.switchProfile}>
              {demoActors.map((actor) => (
                <button
                  type="button"
                  key={actor.id}
                  className={actor.id === activeActor ? styles.profileOptionActive : ""}
                  aria-current={actor.id === activeActor ? "true" : undefined}
                  onClick={() => selectActor(actor)}
                >
                  <span className={styles.profileAvatar}>{actor.name.charAt(0)}</span>
                  <span><strong>{actor.name}</strong><small>{copyForLocale[actor.labelKey]}</small></span>
                  {actor.id === activeActor ? <Check size={15} /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <nav className={styles.navigation} aria-label="Navigation principale">
          <p>VOTRE ESPACE</p>
          {navigation.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={screen === item.id ? styles.navActive : ""} type="button" onClick={() => navigate(item.id)}><Icon size={18} /><span>{copyForLocale[item.labelKey]}</span>{item.id === "notifications" ? <span className={styles.unreadDot} /> : null}</button>;
          })}
          <p className={styles.navSectionLabel}>ESPACE PARTENAIRE</p>
          <button className={screen === "agent" ? styles.navActive : ""} type="button" onClick={() => navigate("agent")}><MapPinIcon /><span>{copyForLocale.navAgent}</span></button>
          <button className={screen === "admin" ? styles.navActive : ""} type="button" onClick={() => navigate("admin")}><LockKeyhole size={18} /><span>{copyForLocale.navAdmin}</span></button>
          <button className={screen === "supportDesk" ? styles.navActive : ""} type="button" onClick={() => navigate("supportDesk")}><Headset size={18} /><span>{copyForLocale.navSupportWorkspace}</span></button>
          <button className={screen === "compliance" ? styles.navActive : ""} type="button" onClick={() => navigate("compliance")}><ClipboardCheck size={18} /><span>{copyForLocale.navCompliance}</span></button>
        </nav>
        <div className={styles.sidebarBottom}>
          <button type="button" onClick={() => { setDocsOpen(true); setDocTab("requirements"); }}><BookOpen size={17} /><span>Centre de documentation</span><ArrowUpRight size={14} /></button>
          <div className={styles.sidebarLanguage}><Globe2 size={15} /><span>{localeName}</span><button type="button" onClick={() => changeLocale(locale === "fr" ? "en" : "fr")}>{locale === "fr" ? "EN" : "FR"}</button></div>
          <div className={styles.sidebarUser}><span className={styles.userAvatar}><UserRound size={17} /></span><span><strong>{activeProfile.name}</strong><small>{copyForLocale[activeProfile.labelKey]}</small></span><LogOut size={15} /></div>
        </div>
      </aside>
      {mobileMenuOpen ? <button className={styles.scrim} aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} /> : null}
      <main className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.breadcrumb}><span>{locale === "fr" ? "Votre espace" : "Your space"}</span><ChevronRight size={14} /><strong>{copyForLocale[activeScreenLabelKey]}</strong></div>
          <div className={styles.topbarActions}>
            <div className={styles.modeSwitcher} aria-label="Mode d’affichage">
              <button type="button" className={displayMode === "prototype" ? styles.modeActive : ""} onClick={() => setDisplayMode("prototype")}>{copyForLocale.prototype}</button>
              <button type="button" onClick={() => setDisplayMode("requirements")}>{copyForLocale.requirements}</button>
              <button type="button" className={displayMode === "split" ? styles.modeActive : ""} onClick={() => setDisplayMode("split")}>{copyForLocale.split}</button>
            </div>
            <button type="button" className={styles.localeButton} onClick={() => changeLocale(locale === "fr" ? "en" : "fr")} aria-label="Changer de langue"><Globe2 size={16} /><span>{locale.toUpperCase()}</span></button>
            <button type="button" className={styles.topIconButton} aria-label="Notifications" onClick={() => navigate("notifications")}><Bell size={19} /><i /></button>
            <button type="button" className={styles.settingsButton} onClick={() => { setDocsOpen(true); setDocTab("settings"); }} aria-label="Ouvrir le centre de documentation"><Settings size={19} /></button>
          </div>
        </header>
        <div className={styles.demoNotice}><span className={styles.demoMark}><Check size={12} /></span><span>{copyForLocale.simulated}</span><button type="button" onClick={() => { setDocsOpen(true); setDocTab("settings"); }}>Réglages de la maquette <ArrowUpRight size={13} /></button></div>
        {pwaError ? <div className={styles.errorBanner} role="alert">{pwaError}<button type="button" onClick={() => setPwaError("")} aria-label="Fermer"><X size={15} /></button></div> : null}
        {demoState !== "normal" ? <div className={`${styles.stateBanner} ${styles[`state_${demoState}`]}`} role="status">
          {demoState === "loading" ? <span className={styles.loadingDot} /> : null}
          {demoState === "loading" ? "Simulation : chargement des données…" : null}
          {demoState === "empty" ? "Simulation : état vide affiché pour les listes de transferts." : null}
          {demoState === "error" ? "Simulation : une erreur empêche le chargement des données." : null}
          {demoState === "offline" ? "Simulation : vous êtes hors ligne. Les données affichées sont locales." : null}
          <button type="button" onClick={() => setDemoState("normal")}>Quitter la simulation</button>
        </div> : null}
        <div className={displayMode === "split" ? styles.splitLayout : styles.screenArea}>
          <section className={displayMode === "split" ? styles.splitPrototype : undefined}>
            <PrototypeScreen
              screen={screen}
              locale={locale}
              transfers={transfers}
              onTransfersChange={updateTransfers}
              onNavigate={navigate}
              simulatedState={demoState}
            />
          </section>
          {displayMode === "split" ? (
            <aside className={styles.splitPanel}>
              <div className={styles.splitHeading}><span>SPÉCIFICATION LIÉE</span><h2>{activeRequirements.length} exigences</h2><p>En lien avec l’écran <code>{screen}</code></p></div>
              {activeRequirements.map((item) => <article key={item.id}><code>{item.id} · {item.priority}</code><h3>{localized(item.title, locale)}</h3><p>{localized(item.description, locale)}</p><button type="button" onClick={() => { setDisplayMode("requirements"); setDocTab("requirements"); }}>Ouvrir dans le cahier <ChevronRight size={14} /></button></article>)}
              {!activeRequirements.length ? <p className={styles.splitEmpty}>Aucune exigence directement reliée à cet écran.</p> : null}
              <button className={styles.openDocumentation} type="button" onClick={() => { setDocsOpen(true); setDocTab("requirements"); }}><FileText size={16} /> Ouvrir le cahier complet</button>
            </aside>
          ) : null}
        </div>
      </main>
      <nav className={styles.mobileBottomNav} aria-label="Navigation mobile">
        <button type="button" className={screen === "home" ? styles.mobileNavActive : ""} onClick={() => navigate("home")} aria-current={screen === "home" ? "page" : undefined}>
          <Home size={21} /><span>{copyForLocale.navHome}</span>
        </button>
        <button type="button" className={screen === "send" ? styles.mobileNavActive : ""} onClick={() => navigate("send")} aria-current={screen === "send" ? "page" : undefined}>
          <ArrowUpRight size={21} /><span>{copyForLocale.navSend}</span>
        </button>
        <button type="button" className={screen === "history" ? styles.mobileNavActive : ""} onClick={() => navigate("history")} aria-current={screen === "history" ? "page" : undefined}>
          <Clock3 size={21} /><span>{copyForLocale.navHistory}</span>
        </button>
        <button type="button" className={mobileMenuOpen ? styles.mobileNavActive : ""} onClick={() => setMobileMenuOpen((open) => !open)} aria-expanded={mobileMenuOpen}>
          <Menu size={21} /><span>{locale === "fr" ? "Plus" : "More"}</span>
        </button>
      </nav>
    </div>
  );
}

function Wordmark({ onClick }: { onClick: () => void }) {
  return <button className={styles.wordmark} type="button" onClick={onClick}><BrandMark /><strong>T TRANSFERT</strong><ChadFlag /></button>;
}

function MapPinIcon() {
  return <Smartphone size={18} />;
}
