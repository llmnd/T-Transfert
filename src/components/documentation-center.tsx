"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  FileText,
  Search,
  X,
} from "lucide-react";
import { DiagramViewer } from "@/components/diagram-viewer";
import { BrandMark, ChadFlag } from "@/components/brand-logo";
import {
  dataModel,
  diagrams,
  glossary,
  modules,
  openQuestions,
  projectGuide,
  requirements,
  roleMatrix,
  securityControls,
} from "@/lib/spec-data";
import { localized } from "@/lib/i18n";
import type {
  DemoState,
  DiagramMetadata,
  DocTab,
  DisplayMode,
  Locale,
  Requirement,
  ScreenId,
} from "@/lib/types";
import styles from "@/styles/documentation.module.css";

interface DocumentationCenterProps {
  locale: Locale;
  initialTab: DocTab;
  displayMode: DisplayMode;
  demoState: DemoState;
  onClose: () => void;
  onDisplayModeChange: (mode: DisplayMode) => void;
  onLocaleChange: (locale: Locale) => void;
  onDemoStateChange: (state: DemoState) => void;
  onReset: () => void;
  onNavigate: (screen: ScreenId) => void;
}

const tabs: { id: DocTab; label: string }[] = [
  { id: "requirements", label: "Cahier des charges" },
  { id: "diagrams", label: "Diagrammes" },
  { id: "data", label: "Modèle de données" },
  { id: "api", label: "API" },
  { id: "security", label: "Sécurité" },
  { id: "roles", label: "Rôles" },
  { id: "glossary", label: "Glossaire" },
  { id: "questions", label: "Points ouverts" },
  { id: "traceability", label: "Traçabilité" },
  { id: "settings", label: "Réglages" },
  { id: "export", label: "Export" },
];

const actorOptions = ["client", "agent", "admin", "compliance", "support", "all"];
const priorities = ["critical", "high", "medium", "low"] as const;
const statuses = ["proposed", "validated", "in_progress", "done", "blocked"] as const;

function exportJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    requirements,
    diagrams,
    dataModel,
    securityControls,
    roleMatrix,
    glossary,
    openQuestions,
    projectGuide,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "t-transfert-specifications.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function DocumentationCenter({
  locale,
  initialTab,
  displayMode,
  demoState,
  onClose,
  onDisplayModeChange,
  onLocaleChange,
  onDemoStateChange,
  onReset,
  onNavigate,
}: DocumentationCenterProps) {
  const [activeTab, setActiveTab] = useState<DocTab>(initialTab);
  const [query, setQuery] = useState("");
  const [actor, setActor] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [selectedDiagram, setSelectedDiagram] = useState<DiagramMetadata>(
    diagrams.find((diagram) => diagram.id === "D04") ?? diagrams[0],
  );
  const [apiSource, setApiSource] = useState("");
  const [apiError, setApiError] = useState("");
  const [notice, setNotice] = useState("");
  const [showAllDiagrams, setShowAllDiagrams] = useState(false);

  useEffect(() => {
    if (activeTab !== "api" || apiSource) return;
    let active = true;
    fetch("/api/spec/api")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Chargement de l’API impossible (${response.status}).`);
        return response.text();
      })
      .then((source) => {
        if (active) setApiSource(source);
      })
      .catch((error: unknown) => {
        if (active) setApiError(error instanceof Error ? error.message : "Erreur de lecture du contrat API.");
      });
    return () => {
      active = false;
    };
  }, [activeTab, apiSource]);

  const filteredRequirements = useMemo(() => {
    const term = query.trim().toLocaleLowerCase(locale);
    return requirements.filter((item) => {
      const text = `${item.id} ${localized(item.title, locale)} ${localized(item.description, locale)}`.toLocaleLowerCase(locale);
      return (
        (!term || text.includes(term)) &&
        (!actor || item.actor === actor) &&
        (!priority || item.priority === priority) &&
        (!status || item.status === status) &&
        (!moduleId || item.module === moduleId)
      );
    });
  }, [actor, locale, moduleId, priority, query, status]);

  const visibleDiagrams = useMemo(() => {
    const term = query.trim().toLocaleLowerCase(locale);
    const matches = diagrams.filter((diagram) =>
      `${diagram.id} ${diagram.title} ${diagram.description} ${diagram.audience}`
        .toLocaleLowerCase(locale)
        .includes(term),
    );
    return showAllDiagrams ? matches : matches.filter((diagram) =>
      ["D04", "D05", "D07", "D14", "D17"].includes(diagram.id),
    );
  }, [locale, query, showAllDiagrams]);

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  }

  function renderRequirements() {
    const guide = projectGuide[locale];
    return (
      <>
        <section className={styles.projectGuide} aria-labelledby="project-guide-title">
          <div className={styles.guideCover}>
            <span className={styles.guideEyebrow}>{locale === "fr" ? "GUIDE DE LECTURE · 6 CHAPITRES" : "A PLAIN-LANGUAGE GUIDE · 6 CHAPTERS"}</span>
            <h2 id="project-guide-title">{guide.title}</h2>
            <p>{guide.introduction}</p>
            <nav className={styles.guideContents} aria-label={locale === "fr" ? "Sommaire du guide" : "Guide contents"}>
              {guide.chapters.map((chapter, index) => (
                <a key={chapter.id} href={`#guide-${chapter.id}`}><span>{String(index + 1).padStart(2, "0")}</span>{chapter.title}</a>
              ))}
            </nav>
          </div>
          <div className={styles.guideChapters}>
            {guide.chapters.map((chapter, index) => (
              <article className={styles.guideChapter} id={`guide-${chapter.id}`} key={chapter.id}>
                <span>{locale === "fr" ? `CHAPITRE ${String(index + 1).padStart(2, "0")}` : `CHAPTER ${String(index + 1).padStart(2, "0")}`}</span>
                <h3>{chapter.title}</h3>
                {chapter.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </article>
            ))}
          </div>
        </section>
        <section className={styles.detailedRequirements} id="detailed-requirements" aria-labelledby="detailed-requirements-title">
          <div className={styles.requirementsIntro}>
            <span>{locale === "fr" ? "RÉFÉRENCE DÉTAILLÉE" : "DETAILED REFERENCE"}</span>
            <h3 id="detailed-requirements-title">{locale === "fr" ? "Les exigences du produit" : "Product requirements"}</h3>
            <p>{locale === "fr" ? "Les fiches ci-dessous précisent les fonctions attendues. Elles complètent le récit du projet et peuvent être recherchées ou filtrées pour retrouver un besoin précis." : "The entries below specify the expected features. They complement the project narrative and can be searched or filtered to find a specific need."}</p>
          </div>
          <div className={styles.filters}>
            <label className={styles.search}>
              <Search size={17} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une exigence…" />
            </label>
            <select aria-label="Filtrer par acteur" value={actor} onChange={(event) => setActor(event.target.value)}>
              <option value="">Tous les acteurs</option>
              {actorOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <select aria-label="Filtrer par priorité" value={priority} onChange={(event) => setPriority(event.target.value)}>
              <option value="">Toutes priorités</option>
              {priorities.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <select aria-label="Filtrer par statut" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              {statuses.map((option) => <option key={option} value={option}>{option.replace("_", " ")}</option>)}
            </select>
            <select aria-label="Filtrer par module" value={moduleId} onChange={(event) => setModuleId(event.target.value)}>
              <option value="">Tous les modules</option>
              {modules.map((item) => <option key={item.id} value={item.id}>{localized(item.label, locale)}</option>)}
            </select>
          </div>
          <div className={styles.sectionHeading}>
            <p>{filteredRequirements.length} exigences</p>
            <a href="#requirements-list">Sommaire <ChevronDown size={14} /></a>
          </div>
          <div className={styles.requirementList} id="requirements-list">
            {filteredRequirements.length ? filteredRequirements.map((item) => (
              <RequirementCard key={item.id} item={item} locale={locale} onNavigate={onNavigate} />
            )) : <div className={styles.empty}>Aucune exigence ne correspond à ces filtres.</div>}
          </div>
        </section>
      </>
    );
  }

  function renderDiagrams() {
    return (
      <div className={styles.diagramsLayout}>
        <aside className={styles.diagramList}>
          <label className={styles.search}>
            <Search size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Chercher un diagramme…" />
          </label>
          <button className={styles.showAll} type="button" onClick={() => setShowAllDiagrams((value) => !value)}>
            {showAllDiagrams ? "Afficher les prioritaires" : "Afficher les 22 diagrammes"}
          </button>
          {visibleDiagrams.map((diagram) => (
            <button
              className={`${styles.diagramLink} ${selectedDiagram.id === diagram.id ? styles.diagramLinkActive : ""}`}
              key={diagram.id}
              type="button"
              onClick={() => setSelectedDiagram(diagram)}
            >
              <span>{diagram.id}</span>
              <strong>{diagram.title}</strong>
            </button>
          ))}
          {visibleDiagrams.length === 0 ? <p className={styles.empty}>Aucun diagramme trouvé.</p> : null}
        </aside>
        <DiagramViewer key={selectedDiagram.id} diagram={selectedDiagram} />
      </div>
    );
  }

  function renderDataModel() {
    return (
      <div className={styles.tableWrap}>
        <p className={styles.note}>{dataModel.status}</p>
        <table>
          <thead><tr><th>Table</th><th>Colonnes</th><th>Index</th><th>Relations</th></tr></thead>
          <tbody>
            {dataModel.tables.map((table) => (
              <tr key={table.id}>
                <td><code>{table.id}</code></td>
                <td>{table.columns.map((column) => <code className={styles.inlineCode} key={column}>{column}</code>)}</td>
                <td>{table.indexes.map((index) => <code className={styles.inlineCode} key={index}>{index}</code>)}</td>
                <td>{table.relations.join(" · ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Contraintes métier documentées</h3>
        <ul className={styles.bulletList}>{dataModel.constraints.map((constraint) => <li key={constraint}>{constraint}</li>)}</ul>
      </div>
    );
  }

  function renderApi() {
    return (
      <div className={styles.apiView}>
        <div className={styles.note}>Contrat FastAPI cible — aucune API ni intégration réelle n’est connectée à cette maquette.</div>
        {apiError ? <p className={styles.error} role="alert">{apiError}</p> : null}
        {!apiSource && !apiError ? <p>Chargement du contrat…</p> : null}
        {apiSource ? <pre>{apiSource}</pre> : null}
      </div>
    );
  }

  function renderSecurity() {
    return (
      <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>Menace</th><th>Contrôle documenté</th><th>Exigences liées</th><th>Statut</th></tr></thead>
          <tbody>{securityControls.map((item) => (
            <tr key={item.threat}>
              <td>{item.threat}</td><td>{item.control}</td>
              <td>{item.requirementIds.map((id) => <code className={styles.inlineCode} key={id}>{id}</code>)}</td>
              <td><span className={styles.statusPill}>{item.status}</span></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    );
  }

  function renderRoles() {
    return (
      <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>Action</th>{roleMatrix.roles.map((role) => <th key={role.id}>{role.id}</th>)}</tr></thead>
          <tbody>{roleMatrix.actions.map((action) => (
            <tr key={action}>
              <th>{action}</th>
              {roleMatrix.roles.map((role) => (
                <td key={role.id}>{role.permissions.includes(action) ? <Check className={styles.check} size={16} aria-label="Autorisé" /> : <span className={styles.dash}>—</span>}</td>
              ))}
            </tr>
          ))}</tbody>
        </table>
        <p className={styles.note}>{roleMatrix.note}</p>
      </div>
    );
  }

  function renderGlossary() {
    return (
      <div className={styles.glossaryGrid}>
        {glossary.map((item) => (
          <article key={item.term}><span>TERME</span><h3>{item.term}</h3><p>{item.definition}</p></article>
        ))}
      </div>
    );
  }

  function renderQuestions() {
    return (
      <div className={styles.questionList}>
        {openQuestions.map((item) => (
          <article key={item.id}>
            <div className={styles.questionTop}><code>{item.id}</code><span className={styles.statusPill}>{item.status}</span></div>
            <h3>{item.question}</h3><p>{item.impact}</p>
          </article>
        ))}
      </div>
    );
  }

  function renderTraceability() {
    return (
      <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>Exigence</th><th>Écran(s)</th><th>API(s)</th><th>Table(s)</th><th>Diagramme(s)</th></tr></thead>
          <tbody>{requirements.map((item) => (
            <tr key={item.id}>
              <td><code>{item.id}</code><br />{localized(item.title, locale)}</td>
              <td>{item.screenIds.join(", ") || "—"}</td>
              <td>{item.apiIds.join(", ") || "—"}</td>
              <td>{item.tableIds.join(", ") || "—"}</td>
              <td>{item.diagramIds.join(", ") || "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    );
  }

  function renderSettings() {
    return (
      <div className={styles.settingsGrid}>
        <SettingCard title="Mode d’affichage" description="Choisir la manière de parcourir la maquette.">
          <select value={displayMode} onChange={(event) => onDisplayModeChange(event.target.value as DisplayMode)}>
            <option value="prototype">Maquette</option><option value="requirements">Cahier des charges</option><option value="split">Split</option>
          </select>
        </SettingCard>
        <SettingCard title="Langue" description="Interface prête pour le français et l’anglais.">
          <select value={locale} onChange={(event) => onLocaleChange(event.target.value as Locale)}>
            <option value="fr">Français</option><option value="en">English</option>
          </select>
        </SettingCard>
        <SettingCard title="État simulé" description="Prévisualiser les états usuels d’une interface.">
          <select value={demoState} onChange={(event) => onDemoStateChange(event.target.value as DemoState)}>
            <option value="normal">Normal</option><option value="loading">Chargement</option><option value="empty">Vide</option><option value="error">Erreur</option><option value="offline">Hors-ligne</option>
          </select>
        </SettingCard>
        <SettingCard title="Données de démonstration" description="Effacer les transferts ajoutés et restaurer l’exemple initial.">
        <button className={styles.dangerButton} type="button" onClick={() => { onReset(); showNotice("Données mock réinitialisées."); }}>Réinitialiser les données mock</button>
        </SettingCard>
      </div>
    );
  }

  function renderExport() {
    return (
      <div className={styles.exportGrid}>
        <article><FileText size={23} /><h3>Cahier des charges complet</h3><p>Ouvrir la boîte d’impression pour enregistrer ou imprimer le document en PDF.</p><button type="button" onClick={() => window.print()}>Exporter en PDF <ArrowUpRight size={15} /></button></article>
        <article><Download size={23} /><h3>Diagrammes</h3><p>Choisissez un diagramme dans l’onglet Diagrammes puis exportez-le en SVG ou PNG.</p><button type="button" onClick={() => setActiveTab("diagrams")}>Ouvrir les diagrammes <ArrowUpRight size={15} /></button></article>
        <article><Download size={23} /><h3>Données documentaires</h3><p>Télécharger exigences, rôles, modèle, sécurité et liens de traçabilité en JSON.</p><button type="button" onClick={exportJson}>Télécharger JSON <Download size={15} /></button></article>
      </div>
    );
  }

  return (
    <div className={styles.overlay}>
      <header className={styles.topbar}>
        <Link className={styles.wordmark} href="/fr" aria-label="T Transfert — accueil"><BrandMark /><strong>T TRANSFERT</strong><ChadFlag /></Link>
        <div className={styles.topTitle}><span>ESPACE PRODUIT</span><strong>Centre de documentation</strong></div>
        <div className={styles.topActions}>
          <span className={styles.saveState}><span /> Source versionnée</span>
          <button className={styles.closeButton} type="button" onClick={onClose}><X size={17} /> Fermer</button>
        </div>
      </header>
      <div className={styles.workspace}>
        <aside className={styles.sidebar}>
          <p className={styles.sideEyebrow}>T TRANSFERT · PRODUIT</p>
          <h1>Documentation<br /><em>du produit.</em></h1>
          <p className={styles.sideDescription}>La référence commune pour concevoir, construire et faire évoluer le service.</p>
          <div className={styles.sidebarStats}>
            <div><strong>{requirements.length.toString().padStart(2, "0")}</strong><span>Exigences</span></div>
            <div><strong>22</strong><span>Diagrammes</span></div>
          </div>
          <div className={styles.sidebarFoot}>VERSION 0.1 · MIS À JOUR LE 30 NOV. 2026</div>
        </aside>
        <main className={styles.main}>
          <nav className={styles.tabs} aria-label="Sections de documentation">
            {tabs.map((tab) => (
              <button key={tab.id} type="button" className={activeTab === tab.id ? styles.tabActive : ""} onClick={() => { setActiveTab(tab.id); setQuery(""); }}>
                {tab.label}
              </button>
            ))}
          </nav>
          <div className={styles.content}>
            <div className={styles.contentHeading}>
              <div><span className={styles.eyebrow}>T TRANSFERT / {tabs.find((item) => item.id === activeTab)?.label.toLocaleUpperCase(locale)}</span><h2>{tabs.find((item) => item.id === activeTab)?.label}</h2></div>
              {activeTab === "export" ? <button className={styles.secondaryButton} type="button" onClick={exportJson}>Télécharger JSON <Download size={15} /></button> : null}
            </div>
            {activeTab === "requirements" ? renderRequirements() : null}
            {activeTab === "diagrams" ? renderDiagrams() : null}
            {activeTab === "data" ? renderDataModel() : null}
            {activeTab === "api" ? renderApi() : null}
            {activeTab === "security" ? renderSecurity() : null}
            {activeTab === "roles" ? renderRoles() : null}
            {activeTab === "glossary" ? renderGlossary() : null}
            {activeTab === "questions" ? renderQuestions() : null}
            {activeTab === "traceability" ? renderTraceability() : null}
            {activeTab === "settings" ? renderSettings() : null}
            {activeTab === "export" ? renderExport() : null}
          </div>
          <footer className={styles.docFooter}>
            <span>Une source commune, du besoin au produit.</span>
            <span>Les intégrations réelles sont hors périmètre de la maquette.</span>
          </footer>
        </main>
      </div>
      {notice ? <div className={styles.notice} role="status">{notice}</div> : null}
    </div>
  );
}

function RequirementCard({
  item,
  locale,
  onNavigate,
}: {
  item: Requirement;
  locale: Locale;
  onNavigate: (screen: ScreenId) => void;
}) {
  return (
    <article className={styles.requirementCard}>
      <div className={styles.requirementTop}>
        <code>{item.id}</code>
        <div><span className={`${styles.priority} ${styles[`priority_${item.priority}`]}`}>{item.priority}</span><span className={styles.statusPill}>{item.status.replace("_", " ")}</span></div>
      </div>
      <h3>{localized(item.title, locale)}</h3>
      <p>{localized(item.description, locale)}</p>
      <div className={styles.requirementMeta}>
        <span>{item.actor}</span><span>{modules.find((module) => module.id === item.module)?.label.fr ?? item.module}</span>
        <span>Mis à jour le {item.updatedAt}</span>
      </div>
      {item.screenIds.length ? (
        <div className={styles.screenLinks}>
          <span>Écrans liés</span>
          {item.screenIds.map((screen) => <button key={screen} type="button" onClick={() => onNavigate(screen)}>{screen} <ArrowUpRight size={13} /></button>)}
        </div>
      ) : null}
      <details className={styles.linksDetails}>
        <summary>Liens de traçabilité</summary>
        <p>API : {item.apiIds.join(", ") || "—"} · Tables : {item.tableIds.join(", ") || "—"} · Diagrammes : {item.diagramIds.join(", ") || "—"}</p>
      </details>
    </article>
  );
}

function SettingCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return <article className={styles.settingCard}><div><h3>{title}</h3><p>{description}</p></div>{children}</article>;
}
