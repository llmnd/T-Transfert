"use client";

import {
  formatDayLabel,
  type AdminDashboardStats,
  type AdminLiquidityForecast,
  type AgentDashboardStats,
  type WorkspacePage,
} from "@/features/workspace/core";
import { useId, useState, type ReactNode } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgePercent,
  CheckCircle2,
  ChevronRight,
  Clock3,
  MapPin,
  Minus,
  Plus,
  QrCode,
  ReceiptText,
  TrendingUp,
  UserRound,
  UsersRound,
} from "lucide-react";
import styles from "@/features/workspace/styles";

/* -------------------------------------------------------------------------- */
/*                                  HELPERS                                   */
/* -------------------------------------------------------------------------- */

const nf = (value: number) => value.toLocaleString("fr-FR");

type DashboardPeriodDays = 7 | 30 | 90;
type ActivityChartMode = "line" | "columns";
type DashboardPeriodComparison = AdminDashboardStats["period_comparisons"][number];

const periodLabels: Record<DashboardPeriodDays, string> = {
  7: "7 jours",
  30: "30 jours",
  90: "90 jours",
};

const RESERVE_HORIZON_DAYS = 14;
const RESERVE_ALERT_DAYS = 2;

type StatusCounts = {
  awaiting_payout: number;
  paid_operations: number;
  cancelled_operations: number;
};

function buildStatusItems(stats: StatusCounts) {
  return [
    { label: "En attente de retrait", value: stats.awaiting_payout, tone: "pending" },
    { label: "Payés", value: stats.paid_operations, tone: "paid" },
    { label: "Annulés", value: stats.cancelled_operations, tone: "cancelled" },
  ];
}

/** Plafond « propre » de l'axe Y : 4 graduations entières. */
function niceCeiling(maximum: number) {
  if (maximum <= 4) return 4;
  const raw = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return Math.max(1, nice * magnitude) * 4;
}

/** Courbe lissée sans dépassement (tangentes horizontales). */
function smoothPath(points: { x: number; y: number }[]) {
  if (!points.length) return "";
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x},${point.y}`;
    const previous = points[index - 1];
    const middle = (previous.x + point.x) / 2;
    return `${path} C ${middle},${previous.y} ${middle},${point.y} ${point.x},${point.y}`;
  }, "");
}

function deltaOf(current: number, previous: number) {
  if (previous === 0) {
    return current === 0
      ? { label: "Stable", tone: "flat" as const }
      : { label: "Nouveau", tone: "up" as const };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  return {
    label: `${percent > 0 ? "+" : ""}${percent} %`,
    tone: percent > 0 ? ("up" as const) : percent < 0 ? ("down" as const) : ("flat" as const),
  };
}

function formatMoney(value: string, currency: string) {
  const amount = Number(value);
  if (Math.abs(amount) >= 1_000_000) {
    return `${(amount / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M ${currency}`;
  }
  return `${amount.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${currency}`;
}

const todayLabel = () =>
  new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/* -------------------------------------------------------------------------- */
/*                                   ADMIN                                    */
/* -------------------------------------------------------------------------- */

export function AdminDashboard({
  stats,
  loading,
  onNavigate,
}: {
  stats: AdminDashboardStats | null;
  loading: boolean;
  onNavigate: (page: WorkspacePage) => void;
}) {
  const [periodDays, setPeriodDays] = useState<DashboardPeriodDays>(30);

  if (!stats && loading) return null;
  if (!stats) {
    return (
      <p className={styles.muted}>
        Les statistiques ne sont pas disponibles. Actualisez pour réessayer.
      </p>
    );
  }

  const pending = stats.awaiting_payout;
  const selectedPeriod =
    stats.period_comparisons.find((period) => period.days === periodDays) ??
    stats.period_comparisons[0];
  const chartData = stats.daily_operations.slice(-periodDays);

  return (
    <div className={`${styles.dashboardStack} ${styles.adminDashboardStack}`}>
      <header className={styles.dashboardIntro}>
        <div className={styles.dashboardIntroText}>
          <span className={styles.dashboardDate}>{todayLabel()}</span>
          <h2>Vue d’ensemble</h2>
        </div>
        <PeriodSwitch onChange={setPeriodDays} value={periodDays} />
      </header>

      <div className={styles.dashGrid}>
        {selectedPeriod ? (
          <AdminActivityChart
            comparison={selectedPeriod}
            data={chartData}
            periodDays={periodDays}
          />
        ) : null}

        <div className={styles.dashSide}>
          {pending > 0 ? (
            <AttentionCard
              actionLabel="Voir"
              onClick={() => onNavigate("admin-operations")}
              text="Pas encore retirés par le bénéficiaire."
              title={`${nf(pending)} transfert${pending > 1 ? "s" : ""} en attente`}
            />
          ) : null}
          <OperationStatusChart
            items={buildStatusItems(stats)}
            total={stats.total_operations}
          />
        </div>

        <div className={styles.metricStrip}>
          <DashboardMetric
            icon={<UsersRound size={17} />}
            label="Clients"
            onClick={() => onNavigate("clients")}
            value={stats.clients}
          />
          <DashboardMetric
            icon={<UserRound size={17} />}
            label="Agents actifs"
            onClick={() => onNavigate("agents")}
            value={stats.agents}
          />
          <DashboardMetric
            icon={<MapPin size={17} />}
            label="Points actifs"
            onClick={() => onNavigate("points")}
            value={stats.active_points}
          />
          <DashboardMetric
            icon={<ReceiptText size={17} />}
            label="Transferts au total"
            onClick={() => onNavigate("admin-operations")}
            value={stats.total_operations}
          />
        </div>

        <LiquidityPanel
          forecasts={stats.liquidity_forecasts}
          onNavigate={() => onNavigate("financial-reports")}
        />
      </div>

      <nav aria-label="Accès rapide" className={styles.quickActions}>
        <button
          className={styles.quickAction}
          onClick={() => onNavigate("clients")}
          type="button"
        >
          <UsersRound size={16} /> Clients
        </button>
        <button
          className={styles.quickAction}
          onClick={() => onNavigate("admin-operations")}
          type="button"
        >
          <ReceiptText size={16} /> Transferts
        </button>
        <button
          className={styles.quickAction}
          onClick={() => onNavigate("agents")}
          type="button"
        >
          <MapPin size={16} /> Affectations
        </button>
        <button
          className={styles.quickAction}
          onClick={() => onNavigate("pricing")}
          type="button"
        >
          <BadgePercent size={16} /> Tarifs
        </button>
      </nav>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   AGENT                                    */
/* -------------------------------------------------------------------------- */

export function AgentDashboard({
  stats,
  loading,
  onNavigate,
}: {
  stats: AgentDashboardStats | null;
  loading: boolean;
  onNavigate: (page: WorkspacePage) => void;
}) {
  if (!stats && loading) return null;
  if (!stats) {
    return (
      <p className={styles.muted}>
        Les statistiques de votre espace ne sont pas disponibles. Actualisez pour
        réessayer.
      </p>
    );
  }

  const pending = stats.awaiting_payout;

  return (
    <div className={styles.dashboardStack}>
      <header className={styles.dashboardIntro}>
        <div className={styles.dashboardIntroText}>
          <span className={styles.dashboardDate}>{todayLabel()}</span>
          <h2>Que souhaitez-vous faire ?</h2>
        </div>
      </header>

      <div className={styles.actionTiles}>
        <button
          className={`${styles.actionTile} ${styles.actionTilePrimary}`}
          onClick={() => onNavigate("operations")}
          type="button"
        >
          <span className={styles.actionTileIcon}>
            <Plus size={22} />
          </span>
          <strong>Nouveau dépôt</strong>
          <span>Enregistrer un transfert</span>
        </button>
        <button
          className={styles.actionTile}
          onClick={() => onNavigate("payouts")}
          type="button"
        >
          <span className={styles.actionTileIcon}>
            <QrCode size={22} />
          </span>
          <strong>Scanner un retrait</strong>
          <span>Valider un paiement</span>
        </button>
      </div>

      {pending > 0 ? (
        <AttentionCard
          actionLabel="Traiter"
          onClick={() => onNavigate("payouts")}
          text="Des bénéficiaires attendent leur argent sur vos points."
          title={`${nf(pending)} retrait${pending > 1 ? "s" : ""} à traiter`}
        />
      ) : null}

      <div className={styles.metricStrip}>
        <DashboardMetric
          icon={<ReceiptText size={17} />}
          label="Opérations"
          onClick={() => onNavigate("agent-operations")}
          value={stats.total_operations}
        />
        <DashboardMetric
          icon={<Clock3 size={17} />}
          label="À traiter"
          onClick={() => onNavigate("payouts")}
          value={stats.awaiting_payout}
        />
        <DashboardMetric
          icon={<TrendingUp size={17} />}
          label="Payées"
          onClick={() => onNavigate("agent-paid")}
          value={stats.paid_operations}
        />
        <DashboardMetric
          icon={<MapPin size={17} />}
          label="Points affectés"
          onClick={() => onNavigate("agent-points")}
          value={stats.assigned_points}
        />
      </div>

      <div className={styles.dashboardCharts}>
        <DailyOperationsChart data={stats.last_seven_days} />
        <OperationStatusChart
          items={buildStatusItems(stats)}
          total={stats.total_operations}
        />
      </div>

      <p className={styles.dashboardNote}>
        Les paiements Wave s’effectuent dans l’application Wave. Après l’envoi,
        enregistrez la référence ici pour garder une trace vérifiable.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               SHARED PIECES                                */
/* -------------------------------------------------------------------------- */

function PeriodSwitch({
  value,
  onChange,
}: {
  value: DashboardPeriodDays;
  onChange: (days: DashboardPeriodDays) => void;
}) {
  return (
    <div aria-label="Période d’analyse" className={styles.chartPeriodSwitch} role="group">
      {([7, 30, 90] as const).map((days) => (
        <button
          aria-pressed={value === days}
          key={days}
          onClick={() => onChange(days)}
          type="button"
        >
          {periodLabels[days]}
        </button>
      ))}
    </div>
  );
}

function AttentionCard({
  title,
  text,
  actionLabel,
  onClick,
}: {
  title: string;
  text: string;
  actionLabel: string;
  onClick: () => void;
}) {
  return (
    <section className={styles.attentionCard}>
      <span aria-hidden="true" className={styles.attentionIcon}>
        <Clock3 size={20} />
      </span>
      <div className={styles.attentionText}>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      <button className={styles.attentionAction} onClick={onClick} type="button">
        {actionLabel} <ChevronRight size={16} />
      </button>
    </section>
  );
}

export function DashboardMetric({
  label,
  value,
  icon,
  onClick,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className={styles.dashboardMetricIcon}>{icon}</span>
      <strong>{nf(value)}</strong>
      <span className={styles.dashboardMetricLabel}>{label}</span>
      {onClick ? (
        <ChevronRight
          aria-hidden="true"
          className={styles.dashboardMetricChevron}
          size={16}
        />
      ) : null}
    </>
  );

  return onClick ? (
    <button className={styles.dashboardMetric} onClick={onClick} type="button">
      {content}
    </button>
  ) : (
    <article className={styles.dashboardMetric}>{content}</article>
  );
}

/* -------------------------------------------------------------------------- */
/*                     HERO : ACTIVITÉ COMPARÉE (INTERACTIF)                  */
/* -------------------------------------------------------------------------- */

export function AdminActivityChart({
  data,
  periodDays,
  onPeriodChange,
  comparison,
}: {
  data: AdminDashboardStats["daily_operations"];
  periodDays: DashboardPeriodDays;
  onPeriodChange?: (days: DashboardPeriodDays) => void;
  comparison: DashboardPeriodComparison;
}) {
  const [mode, setMode] = useState<ActivityChartMode>("line");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, "");

  const width = 720;
  const height = 270;
  const plotLeft = 40;
  const plotRight = 708;
  const plotTop = 20;
  const plotBottom = 230;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  const maximum = Math.max(1, ...data.map((point) => point.total));
  const scaleMaximum = niceCeiling(maximum);
  const slot = data.length ? plotWidth / data.length : 0;
  const points = data.map((point, index) => ({
    ...point,
    x: plotLeft + slot * (index + 0.5),
    totalY: plotBottom - (point.total / scaleMaximum) * plotHeight,
    paidY: plotBottom - (point.paid / scaleMaximum) * plotHeight,
  }));

  const totalPath = smoothPath(points.map((point) => ({ x: point.x, y: point.totalY })));
  const paidPath = smoothPath(points.map((point) => ({ x: point.x, y: point.paidY })));
  const areaPath = points.length
    ? `${paidPath} L ${points[points.length - 1].x},${plotBottom} L ${points[0].x},${plotBottom} Z`
    : "";

  const barWidth = Math.max(2, Math.min(14, slot * 0.34));
  const labelStep = Math.max(1, Math.ceil((points.length - 1) / 6));
  const labelIndexes = new Set(
    points
      .map((_, index) => index)
      .filter((index) => index % labelStep === 0 || index === points.length - 1),
  );

  const delta = deltaOf(comparison.total, comparison.previous_total);
  const DeltaIcon =
    delta.tone === "up" ? ArrowUpRight : delta.tone === "down" ? ArrowDownRight : Minus;
  const paidRate = comparison.total
    ? Math.round((comparison.paid / comparison.total) * 100)
    : 0;
  const average = data.length ? comparison.total / data.length : 0;

  const insight = !comparison.previous_total
    ? comparison.total
      ? "Aucune opération sur la période précédente."
      : "Aucune opération enregistrée sur cette période."
    : delta.tone === "flat"
      ? `Volume stable par rapport aux ${comparison.days} jours précédents.`
      : `Volume en ${delta.tone === "up" ? "hausse" : "baisse"} par rapport aux ${comparison.days} jours précédents.`;

  const active = activeIndex !== null ? points[activeIndex] : null;
  const tooltipLeft = active
    ? Math.min(88, Math.max(12, (active.x / width) * 100))
    : 0;
  const longDate = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });

  return (
    <section className={`${styles.dashboardChartCard} ${styles.dashHero}`}>
      <header className={styles.dashHeroTop}>
        <div className={styles.dashHeroSummary}>
          <span className={styles.dashHeroLabel}>
            Transferts · {periodLabels[periodDays]}
          </span>
          <div className={styles.dashHeroFigure}>
            <strong>{nf(comparison.total)}</strong>
            <span className={styles.deltaChip} data-tone={delta.tone}>
              <DeltaIcon aria-hidden="true" size={14} /> {delta.label}
            </span>
          </div>
          <p className={styles.dashHeroInsight}>{insight}</p>
        </div>
        <div className={styles.dashHeroControls}>
          {onPeriodChange ? <PeriodSwitch onChange={onPeriodChange} value={periodDays} /> : null}
          <div aria-label="Type de diagramme" className={styles.chartModeSwitch} role="group">
            <button
              aria-pressed={mode === "line"}
              onClick={() => setMode("line")}
              type="button"
            >
              Courbe
            </button>
            <button
              aria-pressed={mode === "columns"}
              onClick={() => setMode("columns")}
              type="button"
            >
              Colonnes
            </button>
          </div>
        </div>
      </header>

      <div
        aria-label={`Opérations et paiements sur les ${periodDays} derniers jours : ${comparison.total} opérations dont ${comparison.paid} payées`}
        className={styles.trendChart}
        role="img"
      >
        <svg
          aria-hidden="true"
          onPointerLeave={() => setActiveIndex(null)}
          viewBox={`0 0 ${width} ${height}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--tt-accent)", stopOpacity: 0.26 }} />
              <stop offset="100%" style={{ stopColor: "var(--tt-accent)", stopOpacity: 0 }} />
            </linearGradient>
          </defs>

          {[0, 1, 2, 3, 4].map((step) => {
            const y = plotBottom - (step / 4) * plotHeight;
            return (
              <g key={step}>
                <line
                  className={styles.chartGridLine}
                  x1={plotLeft}
                  x2={plotRight}
                  y1={y}
                  y2={y}
                />
                <text
                  className={styles.chartAxisText}
                  textAnchor="end"
                  x={plotLeft - 10}
                  y={y + 4}
                >
                  {Math.round((scaleMaximum * step) / 4)}
                </text>
              </g>
            );
          })}

          {points.map((point, index) =>
            labelIndexes.has(index) ? (
              <text
                className={styles.chartAxisText}
                key={`label-${point.day}`}
                textAnchor="middle"
                x={point.x}
                y={height - 12}
              >
                {periodDays === 7
                  ? formatDayLabel(point.day)
                  : new Date(`${point.day}T12:00:00`).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                    })}
              </text>
            ) : null,
          )}

          {active ? (
            <line
              className={styles.trendGuide}
              x1={active.x}
              x2={active.x}
              y1={plotTop}
              y2={plotBottom}
            />
          ) : null}

          {mode === "line" ? (
            <>
              <path className={styles.trendArea} d={areaPath} fill={`url(#${gradientId})`} />
              <path className={styles.trendTotal} d={totalPath} />
              <path className={styles.trendPaid} d={paidPath} />
              {active ? (
                <>
                  <circle className={styles.trendDotTotal} cx={active.x} cy={active.totalY} r="5" />
                  <circle className={styles.trendDotPaid} cx={active.x} cy={active.paidY} r="5" />
                </>
              ) : null}
            </>
          ) : (
            points.map((point, index) => (
              <g
                data-dim={activeIndex !== null && activeIndex !== index}
                key={point.day}
                className={styles.trendBars}
              >
                <rect
                  className={styles.chartTotalBar}
                  height={Math.max(0, plotBottom - point.totalY)}
                  rx={barWidth / 2.4}
                  width={barWidth}
                  x={point.x - barWidth - 1.5}
                  y={point.totalY}
                />
                <rect
                  className={styles.chartPaidBar}
                  height={Math.max(0, plotBottom - point.paidY)}
                  rx={barWidth / 2.4}
                  width={barWidth}
                  x={point.x + 1.5}
                  y={point.paidY}
                />
              </g>
            ))
          )}

          {points.map((point, index) => (
            <rect
              fill="transparent"
              height={plotHeight}
              key={`hit-${point.day}`}
              onPointerDown={() => setActiveIndex(index)}
              onPointerEnter={() => setActiveIndex(index)}
              width={slot}
              x={plotLeft + slot * index}
              y={plotTop}
            />
          ))}
        </svg>

        {active ? (
          <div
            aria-hidden="true"
            className={styles.trendTooltip}
            style={{ left: `${tooltipLeft}%` }}
          >
            <span>{longDate(active.day)}</span>
            <strong>
              {active.total} opération{active.total > 1 ? "s" : ""} · {active.paid} payée
              {active.paid > 1 ? "s" : ""}
            </strong>
          </div>
        ) : null}
      </div>

      <div className={styles.chartLegend}>
        <span>
          <i className={styles.legendTotal} /> Toutes opérations
        </span>
        <span>
          <i className={styles.legendPaid} /> Payées
        </span>
      </div>

      <dl className={styles.dashHeroStats}>
        <div>
          <dt>Payées</dt>
          <dd>
            {nf(comparison.paid)} <small>{paidRate} %</small>
          </dd>
        </div>
        <div>
          <dt>Rythme moyen</dt>
          <dd>
            {average.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}{" "}
            <small>/ jour</small>
          </dd>
        </div>
        <div>
          <dt>Période précédente</dt>
          <dd>
            {nf(comparison.previous_total)}{" "}
            <small>{nf(comparison.previous_paid)} payées</small>
          </dd>
        </div>
      </dl>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                         LIQUIDITÉS : JAUGES DE RÉSERVE                     */
/* -------------------------------------------------------------------------- */

function LiquidityPanel({
  forecasts,
  onNavigate,
}: {
  forecasts: AdminLiquidityForecast[];
  onNavigate: () => void;
}) {
  return (
    <section aria-labelledby="admin-liquidity-title" className={styles.liquidityCard}>
      <header className={styles.liquidityHeader}>
        <div>
          <h3 id="admin-liquidity-title">Liquidités à surveiller</h3>
          <p>
            Réserve estimée sur {RESERVE_HORIZON_DAYS} jours, d’après le solde théorique et les
            mouvements nets récents.
          </p>
        </div>
        {forecasts.length ? (
          <button className={styles.liquidityLink} onClick={onNavigate} type="button">
            Rapports de caisse <ChevronRight aria-hidden="true" size={16} />
          </button>
        ) : null}
      </header>

      {forecasts.length ? (
        <div className={styles.liquidityRows}>
          {forecasts.map((forecast) => {
            const daysRemaining = Number(forecast.estimated_days_remaining);
            const share = Math.min(1, Math.max(0, daysRemaining / RESERVE_HORIZON_DAYS));
            const reserveText =
              daysRemaining <= 0
                ? "Solde théorique nul"
                : daysRemaining < 1
                  ? "Moins d’un jour de réserve"
                  : `≈ ${daysRemaining.toLocaleString("fr-FR", {
                      maximumFractionDigits: 1,
                    })} jours de réserve`;
            const suggestion = Number(forecast.recommended_replenishment);

            return (
              <article
                className={styles.liquidityRow}
                data-severity={forecast.severity}
                key={forecast.point.id}
              >
                <div className={styles.liquidityIdentity}>
                  <strong>{forecast.point.name}</strong>
                  <span>
                    {forecast.point.city} · {forecast.currency}
                  </span>
                </div>

                <div className={styles.reserveGauge}>
                  <div
                    aria-label={reserveText}
                    aria-valuemax={RESERVE_HORIZON_DAYS}
                    aria-valuemin={0}
                    aria-valuenow={Math.round(daysRemaining * 10) / 10}
                    className={styles.reserveTrack}
                    role="meter"
                  >
                    <span
                      className={styles.reserveFill}
                      style={{ width: `${Math.max(2, share * 100)}%` }}
                    />
                    <i
                      className={styles.reserveMarker}
                      style={{ left: `${(RESERVE_ALERT_DAYS / RESERVE_HORIZON_DAYS) * 100}%` }}
                      title={`Seuil de ${RESERVE_ALERT_DAYS} jours`}
                    />
                  </div>
                  <small>{reserveText}</small>
                </div>

                <dl className={styles.liquidityFigures}>
                  <div>
                    <dt>Solde théorique</dt>
                    <dd title={`${forecast.balance} ${forecast.currency}`}>
                      {formatMoney(forecast.balance, forecast.currency)}
                    </dd>
                  </div>
                  <div>
                    <dt>Sortie nette / jour</dt>
                    <dd>{formatMoney(forecast.average_daily_net_outflow, forecast.currency)}</dd>
                  </div>
                  <div>
                    <dt>Suggestion 2 jours</dt>
                    <dd>
                      {suggestion > 0
                        ? formatMoney(forecast.recommended_replenishment, forecast.currency)
                        : "—"}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      ) : (
        <p className={styles.liquidityEmpty}>
          <CheckCircle2 aria-hidden="true" size={18} />
          Aucune caisse ouverte ne franchit le seuil d’alerte pour l’instant.
        </p>
      )}

      <p className={styles.liquidityNote}>
        Estimation indicative, calculée à partir d’au moins 5 jours de mouvements. Aucun
        approvisionnement n’est exécuté automatiquement.
      </p>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                          GRAPHIQUES COMPLÉMENTAIRES                        */
/* -------------------------------------------------------------------------- */

export function DailyOperationsChart({
  data,
}: {
  data: AdminDashboardStats["last_seven_days"];
}) {
  const maximum = Math.max(1, ...data.map((point) => point.total));
  const weekTotal = data.reduce((sum, point) => sum + point.total, 0);
  const weekPaid = data.reduce((sum, point) => sum + point.paid, 0);

  return (
    <section className={styles.dashboardChartCard}>
      <div className={styles.dashboardChartHeading}>
        <h3>Cette semaine</h3>
        <p>
          {nf(weekTotal)} transfert{weekTotal > 1 ? "s" : ""}, dont {nf(weekPaid)}{" "}
          payé{weekPaid > 1 ? "s" : ""}
        </p>
      </div>
      <div
        aria-label="Transferts des sept derniers jours"
        className={styles.barChart}
        role="img"
      >
        {data.map((point) => (
          <div className={styles.barCol} key={point.day}>
            <span className={styles.barValue}>{point.total || ""}</span>
            <div className={styles.barTrack}>
              {point.total > 0 ? (
                <div
                  className={styles.barTotal}
                  style={{ height: `${(point.total / maximum) * 100}%` }}
                >
                  <div
                    className={styles.barPaid}
                    style={{ height: `${(point.paid / point.total) * 100}%` }}
                  />
                </div>
              ) : null}
            </div>
            <span className={styles.barDay}>{formatDayLabel(point.day)}</span>
          </div>
        ))}
      </div>
      <div className={styles.chartLegend}>
        <span>
          <i className={styles.legendPaid} /> Payés
        </span>
        <span>
          <i className={styles.legendPending} /> Autres
        </span>
      </div>
    </section>
  );
}

export function OperationStatusChart({
  total,
  items,
}: {
  total: number;
  items: { label: string; value: number; tone: string }[];
}) {
  return (
    <section className={styles.dashboardChartCard}>
      <div className={styles.dashboardChartHeading}>
        <h3>Répartition</h3>
        <p>{nf(total)} opération(s) au total</p>
      </div>
      <div
        aria-label="Répartition des opérations par statut"
        className={styles.statusBar}
        role="img"
      >
        {total === 0 ? (
          <span className={styles.statusBarEmpty} />
        ) : (
          items
            .filter((item) => item.value > 0)
            .map((item) => (
              <span
                data-tone={item.tone}
                key={item.label}
                style={{ flexGrow: item.value }}
              />
            ))
        )}
      </div>
      <ul className={styles.statusLegend}>
        {items.map((item) => {
          const percentage = total ? Math.round((item.value / total) * 100) : 0;
          return (
            <li key={item.label}>
              <i data-tone={item.tone} />
              <span>{item.label}</span>
              <small>{percentage} %</small>
              <strong>{nf(item.value)}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}