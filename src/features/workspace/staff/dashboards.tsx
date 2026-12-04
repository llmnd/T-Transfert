"use client";

import { formatDayLabel, type AdminDashboardStats, type AgentDashboardStats, type WorkspacePage } from "@/features/workspace/core";
import { type ReactNode } from "react";
import { BadgePercent, ChevronRight, Clock3, MapPin, Plus, QrCode, ReceiptText, TrendingUp, UserRound, UsersRound } from "lucide-react";
import styles from "@/features/workspace/styles";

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
    return <p className={styles.muted}>Les statistiques ne sont pas disponibles. Actualisez pour réessayer.</p>;
  }

  const statusItems = [
    { label: "En attente de retrait", value: stats.awaiting_payout, tone: "pending" },
    { label: "Payés", value: stats.paid_operations, tone: "paid" },
    { label: "Annulés", value: stats.cancelled_operations, tone: "cancelled" },
  ];

  return (
    <div className={styles.dashboardStack}>
      <section className={styles.dashboardWelcome}>
        <div>
          <p>TABLEAU DE BORD ADMINISTRATEUR</p>
          <h2>Vue claire sur votre réseau</h2>
          <span>Indicateurs calculés à partir des données enregistrées dans T‑Transfert.</span>
        </div>
        <div className={styles.dashboardWelcomeMeta}>
          <span>{stats.active_assignments} affectation(s) active(s)</span>
          <span>{stats.active_points} point(s) actif(s)</span>
        </div>
      </section>
      <div className={styles.dashboardMetrics}>
        <DashboardMetric label="Clients" value={stats.clients} icon={<UsersRound size={18} />} onClick={() => onNavigate("clients")} />
        <DashboardMetric label="Agents actifs" value={stats.agents} icon={<UserRound size={18} />} onClick={() => onNavigate("agents")} />
        <DashboardMetric label="Points actifs" value={stats.active_points} icon={<MapPin size={18} />} onClick={() => onNavigate("points")} />
        <DashboardMetric label="Transferts enregistrés" value={stats.total_operations} icon={<ReceiptText size={18} />} onClick={() => onNavigate("admin-operations")} />
      </div>
      <div className={styles.dashboardCharts}>
        <DailyOperationsChart data={stats.last_seven_days} />
        <OperationStatusChart total={stats.total_operations} items={statusItems} />
      </div>
      <section className={styles.dashboardShortcuts}>
        <div><strong>Accès rapide</strong><span>Gérez les éléments essentiels de votre réseau.</span></div>
        <button className={styles.secondaryButton} onClick={() => onNavigate("clients")} type="button"><UsersRound size={16} /> Clients</button>
        <button className={styles.secondaryButton} onClick={() => onNavigate("admin-operations")} type="button"><ReceiptText size={16} /> Transferts</button>
        <button className={styles.secondaryButton} onClick={() => onNavigate("agents")} type="button"><MapPin size={16} /> Affectations</button>
        <button className={styles.secondaryButton} onClick={() => onNavigate("pricing")} type="button"><BadgePercent size={16} /> Tarifs</button>
      </section>
    </div>
  );
}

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
    return <p className={styles.muted}>Les statistiques de votre espace ne sont pas disponibles. Actualisez pour réessayer.</p>;
  }
  const statusItems = [
    { label: "En attente de retrait", value: stats.awaiting_payout, tone: "pending" },
    { label: "Payés", value: stats.paid_operations, tone: "paid" },
    { label: "Annulés", value: stats.cancelled_operations, tone: "cancelled" },
  ];

  return (
    <div className={styles.dashboardStack}>
      <section className={`${styles.dashboardWelcome} ${styles.agentWelcome}`}>
        <div>
          <p>ESPACE AGENT</p>
          <h2>Votre activité, en un coup d’œil</h2>
          <span>Statistiques complètes des opérations liées à vos points de vente actifs.</span>
        </div>
        <div className={styles.agentDashboardActions}>
          <button className={styles.dashboardPrimaryAction} onClick={() => onNavigate("operations")} type="button"><Plus size={17} /> Nouveau dépôt</button>
          <button className={styles.dashboardLightAction} onClick={() => onNavigate("payouts")} type="button"><QrCode size={17} /> Scanner un retrait</button>
        </div>
      </section>
      <div className={styles.dashboardMetrics}>
        <DashboardMetric label="Opérations totales" value={stats.total_operations} icon={<ReceiptText size={18} />} onClick={() => onNavigate("agent-operations")} />
        <DashboardMetric label="À traiter" value={stats.awaiting_payout} icon={<Clock3 size={18} />} onClick={() => onNavigate("payouts")} />
        <DashboardMetric label="Paiements confirmés" value={stats.paid_operations} icon={<TrendingUp size={18} />} onClick={() => onNavigate("agent-paid")} />
        <DashboardMetric label="Points affectés" value={stats.assigned_points} icon={<MapPin size={18} />} onClick={() => onNavigate("agent-points")} />
      </div>
      <div className={styles.dashboardCharts}>
        <DailyOperationsChart data={stats.last_seven_days} />
        <OperationStatusChart total={stats.total_operations} items={statusItems} />
      </div>
      <p className={styles.dashboardNote}>
        Les paiements Wave s’effectuent dans l’application Wave. Après l’envoi, enregistrez la référence ici pour garder une trace vérifiable.
      </p>
    </div>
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
      <span className={styles.dashboardMetricLabel}>{label}</span>
      <strong>{value.toLocaleString("fr-FR")}</strong>
      {onClick ? <span className={styles.dashboardMetricLink}>Voir le détail <ChevronRight size={14} /></span> : null}
    </>
  );
  return onClick ? (
    <button className={styles.dashboardMetric} onClick={onClick} type="button">{content}</button>
  ) : (
    <article className={styles.dashboardMetric}>{content}</article>
  );
}

export function DailyOperationsChart({
  data,
}: {
  data: AdminDashboardStats["last_seven_days"];
}) {
  const maximum = Math.max(1, ...data.map((point) => point.total));
  const plotHeight = 136;
  const baseline = 174;
  return (
    <section className={styles.dashboardChartCard}>
      <div className={styles.dashboardChartHeading}>
        <div><h3>Activité récente</h3><p>Nombre de transferts sur les 7 derniers jours</p></div>
        <span className={styles.chartPeriod}>7 jours</span>
      </div>
      <div className={styles.chartLegend}>
        <span><i className={styles.legendPaid} /> Payés</span>
        <span><i className={styles.legendPending} /> Autres statuts</span>
      </div>
      <svg aria-label="Graphique des transferts des sept derniers jours" className={styles.dailyChart} role="img" viewBox="0 0 680 220">
        <title>Transferts créés et payés par jour</title>
        {[0, 1, 2, 3].map((line) => {
          const y = baseline - (plotHeight / 3) * line;
          return <line key={line} x1="30" x2="660" y1={y} y2={y} className={styles.chartGridLine} />;
        })}
        {data.map((point, index) => {
          const x = 49 + index * 89;
          const totalHeight = (point.total / maximum) * plotHeight;
          const paidHeight = (point.paid / maximum) * plotHeight;
          const otherHeight = totalHeight - paidHeight;
          return (
            <g key={point.day}>
              {otherHeight > 0 ? <rect className={styles.chartOtherBar} height={otherHeight} rx="5" width="38" x={x} y={baseline - totalHeight} /> : null}
              {paidHeight > 0 ? <rect className={styles.chartPaidBar} height={paidHeight} rx="5" width="38" x={x} y={baseline - paidHeight} /> : null}
              <text className={styles.chartValue} textAnchor="middle" x={x + 19} y={Math.max(20, baseline - totalHeight - 8)}>{point.total || ""}</text>
              <text className={styles.chartDay} textAnchor="middle" x={x + 19} y="202">{formatDayLabel(point.day)}</text>
            </g>
          );
        })}
      </svg>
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
        <div><h3>État des opérations</h3><p>Répartition selon le statut courant</p></div>
      </div>
      <div className={styles.statusChartTotal}><strong>{total.toLocaleString("fr-FR")}</strong><span>opérations au total</span></div>
      <div className={styles.statusChartRows}>
        {items.map((item) => {
          const percentage = total ? (item.value / total) * 100 : 0;
          return (
            <div className={styles.statusChartRow} key={item.label}>
              <div><span>{item.label}</span><strong>{item.value.toLocaleString("fr-FR")}</strong></div>
              <div aria-label={`${Math.round(percentage)} %`} className={styles.statusTrack}>
                <span className={styles[`statusFill_${item.tone}`]} style={{ width: `${percentage}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
