"use client";

import {
  formatDayLabel,
  type AdminDashboardStats,
  type AgentDashboardStats,
  type WorkspacePage,
} from "@/features/workspace/core";
import { useState, type ReactNode } from "react";
import {
  BadgePercent,
  ChevronRight,
  Clock3,
  MapPin,
  Plus,
  QrCode,
  ReceiptText,
  TrendingUp,
  UserRound,
  UsersRound,
} from "lucide-react";
import styles from "@/features/workspace/styles";

const nf = (value: number) => value.toLocaleString("fr-FR");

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
  if (!stats && loading) return null;
  if (!stats) {
    return (
      <p className={styles.muted}>
        Les statistiques ne sont pas disponibles. Actualisez pour réessayer.
      </p>
    );
  }

  const pending = stats.awaiting_payout;

  return (
    <div className={styles.dashboardStack}>

      {pending > 0 ? (
        <AttentionCard
          actionLabel="Voir les transferts"
          onClick={() => onNavigate("admin-operations")}
          text="Ces transferts n’ont pas encore été retirés par le bénéficiaire."
          title={`${nf(pending)} transfert${pending > 1 ? "s" : ""} en attente de retrait`}
        />
      ) : null}

      <div className={styles.dashboardMetrics}>
        <DashboardMetric
          icon={<UsersRound size={18} />}
          label="Clients"
          onClick={() => onNavigate("clients")}
          value={stats.clients}
        />
        <DashboardMetric
          icon={<UserRound size={18} />}
          label="Agents actifs"
          onClick={() => onNavigate("agents")}
          value={stats.agents}
        />
        <DashboardMetric
          icon={<MapPin size={18} />}
          label="Points actifs"
          onClick={() => onNavigate("points")}
          value={stats.active_points}
        />
        <DashboardMetric
          icon={<ReceiptText size={18} />}
          label="Transferts"
          onClick={() => onNavigate("admin-operations")}
          value={stats.total_operations}
        />
      </div>

      <div className={styles.dashboardCharts}>
        <AdminActivityChart data={stats.last_seven_days} />
        <OperationStatusChart
          items={buildStatusItems(stats)}
          total={stats.total_operations}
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
        <h2>Que souhaitez-vous faire ?</h2>
        <p>Vos deux actions principales, à portée de pouce.</p>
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

      <div className={styles.dashboardMetrics}>
        <DashboardMetric
          icon={<ReceiptText size={18} />}
          label="Opérations"
          onClick={() => onNavigate("agent-operations")}
          value={stats.total_operations}
        />
        <DashboardMetric
          icon={<Clock3 size={18} />}
          label="À traiter"
          onClick={() => onNavigate("payouts")}
          value={stats.awaiting_payout}
        />
        <DashboardMetric
          icon={<TrendingUp size={18} />}
          label="Payées"
          onClick={() => onNavigate("agent-paid")}
          value={stats.paid_operations}
        />
        <DashboardMetric
          icon={<MapPin size={18} />}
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

type ActivityChartMode = "line" | "columns";

export function AdminActivityChart({
  data,
}: {
  data: AdminDashboardStats["last_seven_days"];
}) {
  const [mode, setMode] = useState<ActivityChartMode>("line");
  const maximum = Math.max(1, ...data.map((point) => point.total));
  const scaleMaximum = Math.max(4, Math.ceil(maximum / 4) * 4);
  const weekTotal = data.reduce((sum, point) => sum + point.total, 0);
  const weekPaid = data.reduce((sum, point) => sum + point.paid, 0);
  const average = data.length ? weekTotal / data.length : 0;
  const chartWidth = 700;
  const chartHeight = 250;
  const plotLeft = 36;
  const plotRight = 690;
  const plotTop = 16;
  const plotBottom = 208;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;
  const groupWidth = data.length ? plotWidth / data.length : 0;
  const points = data.map((point, index) => {
    const x = plotLeft + groupWidth * (index + 0.5);
    return {
      ...point,
      x,
      totalY: plotBottom - (point.total / scaleMaximum) * plotHeight,
      paidY: plotBottom - (point.paid / scaleMaximum) * plotHeight,
    };
  });
  const totalLine = points.map((point) => `${point.x},${point.totalY}`).join(" ");
  const paidLine = points.map((point) => `${point.x},${point.paidY}`).join(" ");
  const barWidth = Math.min(20, groupWidth * 0.24);

  return (
    <section className={styles.dashboardChartCard}>
      <div className={styles.dashboardChartTopline}>
        <div className={styles.dashboardChartHeading}>
          <h3>Activité comparée</h3>
          <p>
            {nf(weekTotal)} opérations · {nf(weekPaid)} payées · rythme moyen{" "}
            {average.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}/jour
          </p>
        </div>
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

      <div
        aria-label={`Comparaison des opérations et paiements sur les sept derniers jours, en ${mode === "line" ? "courbe" : "colonnes"}`}
        className={styles.dashboardTrendChart}
        role="img"
      >
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          {[0, 1, 2, 3, 4].map((step) => {
            const y = plotBottom - (step / 4) * plotHeight;
            return (
              <line
                className={styles.chartGridLine}
                key={step}
                x1={plotLeft}
                x2={plotRight}
                y1={y}
                y2={y}
              />
            );
          })}
          {mode === "line" ? (
            <>
              <polyline className={styles.chartTotalLine} points={totalLine} />
              <polyline className={styles.chartPaidLine} points={paidLine} />
              {points.map((point) => (
                <g key={point.day}>
                  <circle
                    className={styles.chartTotalPoint}
                    cx={point.x}
                    cy={point.totalY}
                    r="4"
                  >
                    <title>
                      {formatDayLabel(point.day)} : {point.total} opérations
                    </title>
                  </circle>
                  <circle
                    className={styles.chartPaidPoint}
                    cx={point.x}
                    cy={point.paidY}
                    r="4"
                  >
                    <title>
                      {formatDayLabel(point.day)} : {point.paid} paiements
                    </title>
                  </circle>
                </g>
              ))}
            </>
          ) : (
            points.map((point) => (
              <g key={point.day}>
                <rect
                  className={styles.chartTotalBar}
                  height={plotBottom - point.totalY}
                  rx="5"
                  width={barWidth}
                  x={point.x - barWidth - 2}
                  y={point.totalY}
                >
                  <title>
                    {formatDayLabel(point.day)} : {point.total} opérations
                  </title>
                </rect>
                <rect
                  className={styles.chartPaidBar}
                  height={plotBottom - point.paidY}
                  rx="5"
                  width={barWidth}
                  x={point.x + 2}
                  y={point.paidY}
                >
                  <title>
                    {formatDayLabel(point.day)} : {point.paid} paiements
                  </title>
                </rect>
              </g>
            ))
          )}
        </svg>
        <div aria-hidden="true" className={styles.chartDayLabels}>
          {points.map((point) => (
            <span key={point.day}>{formatDayLabel(point.day)}</span>
          ))}
        </div>
      </div>

      <div className={styles.chartLegend}>
        <span>
          <i className={styles.legendTotal} /> Toutes opérations
        </span>
        <span>
          <i className={styles.legendPaid} /> Payées
        </span>
      </div>
    </section>
  );
}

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