import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle, Download, RefreshCw, X } from "lucide-react";
import Layout from "../../components/Layout";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";

const AUDIT_TYPES = [
  "",
  "ELIGIBILITY_RECOMPUTED",
  "DUPLICATE_BLOCKED",
  "TIER_POLICY_BLOCKED",
  "ACADEMIC_VERIFIED",
  "RESUME_PARSED",
  "RESUME_VERIFIED",
  "SLOTS_ALLOCATED",
  "OFFER_APPROVED",
  "BROADCAST_SENT",
];

function auditBadgeClass(type) {
  if (type === "DUPLICATE_BLOCKED" || type === "TIER_POLICY_BLOCKED") return "badge-danger";
  if (type === "ACADEMIC_VERIFIED" || type === "RESUME_VERIFIED" || type === "OFFER_APPROVED") {
    return "badge-verified";
  }
  if (type === "SLOTS_ALLOCATED" || type === "ELIGIBILITY_RECOMPUTED") return "tier-super-dream";
  return "badge-neutral";
}

function formatAuditTime(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const tooltipStyle = {
  backgroundColor: "var(--bg-surface)",
  border: "1px solid var(--border-strong)",
  borderRadius: "8px",
  fontSize: "12px",
  color: "var(--text-primary)",
  boxShadow: "none",
};
const tooltipItemStyle = { color: "var(--text-primary)" };
const tooltipLabelStyle = { color: "var(--text-secondary)", fontWeight: 600, marginBottom: "2px" };

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [branches, setBranches] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [skillRadar, setSkillRadar] = useState([]);
  const [drives, setDrives] = useState([]);
  const [selectedDriveId, setSelectedDriveId] = useState("");
  const [funnel, setFunnel] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [mongoConnected, setMongoConnected] = useState(true);
  const [auditType, setAuditType] = useState("");
  const [exportType, setExportType] = useState("applications");
  const [exporting, setExporting] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const [sumRes, brRes, coRes, srRes, drRes, auRes] = await Promise.all([
        api.analyticsSummary(),
        api.analyticsBranchBreakdown(),
        api.analyticsCompanyBreakdown(),
        api.analyticsSkillRadar(12),
        api.getInternships(),
        api.getAuditFeed({ limit: 30, activity_type: auditType }),
      ]);
      setSummary(sumRes.data || null);
      setBranches((brRes.data && brRes.data.breakdown) || []);
      setCompanies(((coRes.data && coRes.data.breakdown) || []).slice(0, 10));
      setSkillRadar(srRes.data || []);
      const driveList = drRes.data || [];
      setDrives(driveList);
      if (!selectedDriveId && driveList.length > 0) {
        setSelectedDriveId(String(driveList[0].Internship_ID));
      }
      setAuditEvents((auRes.data && auRes.data.events) || []);
      setMongoConnected(Boolean(auRes.data && auRes.data.mongo_connected));
    } catch (err) {
      setError(err.message || "Failed to load placement analytics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedDriveId) return;
    api
      .analyticsDriveFunnel(selectedDriveId)
      .then((res) => setFunnel(res.data || null))
      .catch(() => setFunnel(null));
  }, [selectedDriveId]);

  const refreshAudit = async (typeVal) => {
    setAuditType(typeVal);
    try {
      const res = await api.getAuditFeed({ limit: 30, activity_type: typeVal });
      setAuditEvents((res.data && res.data.events) || []);
      setMongoConnected(Boolean(res.data && res.data.mongo_connected));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExport = async (format) => {
    setExporting(format);
    setError("");
    try {
      await api.exportAnalyticsReport(format, exportType);
    } catch (err) {
      setError(err.message || "Report export failed.");
    } finally {
      setExporting("");
    }
  };

  const funnelStages = funnel
    ? [
        { label: "Eligible", count: funnel.eligible, color: "#9A9890" },
        { label: "Applied", count: funnel.applied, color: "#7BA3C9" },
        { label: "Shortlisted", count: funnel.shortlisted, color: "#D97757" },
        { label: "Selected", count: funnel.selected, color: "#73B391" },
      ]
    : [];
  const funnelMax = Math.max(1, ...funnelStages.map((s) => s.count || 0));

  return (
    <Layout
      title="Placement Analytics"
      subtitle="Campus placement metrics, conversion funnel, skill gap radar, and automation audit stream"
      requiredRole="admin"
    >
      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)] text-[14px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadDashboard}
              className="inst-btn-secondary py-1.5 px-3 text-[14px]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[var(--danger-text)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Export Toolbar */}
      <div className="inst-card px-4 py-3 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-[var(--text-secondary)] font-medium">Blocked Automation Guards:</span>
          <span className="badge-base badge-danger font-mono-data">
            {summary ? summary.blocked_duplicates : 0} Duplicate
          </span>
          <span className="badge-base badge-warning font-mono-data">
            {summary ? summary.blocked_tier_policy : 0} Tier Policy
          </span>
          <span className="badge-base badge-neutral font-mono-data">
            {summary ? summary.total_interviews_scheduled : 0} Slots Scheduled
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={exportType}
            onChange={(e) => setExportType(e.target.value)}
            className="inst-input w-auto max-w-full py-1.5 text-[13px]"
          >
            <option value="applications">Applications Report</option>
            <option value="placements">Selected Placements</option>
            <option value="eligibility">Drive Eligibility Matrix</option>
          </select>
          <button
            type="button"
            disabled={exporting === "csv"}
            onClick={() => handleExport("csv")}
            className="inst-btn-secondary py-1.5 px-3 text-[13px]"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            {exporting === "csv" ? "Exporting..." : "CSV"}
          </button>
          <button
            type="button"
            disabled={exporting === "pdf"}
            onClick={() => handleExport("pdf")}
            className="inst-btn-primary py-1.5 px-3 text-[13px]"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            {exporting === "pdf" ? "Exporting..." : "PDF"}
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            className="inst-btn-secondary py-1.5 px-2.5"
            title="Refresh metrics"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="inst-card p-4">
          <div className="text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
            Total Students
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[var(--text-primary)] mt-1">
            {loading ? "—" : summary?.total_students ?? 0}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
            Active Drives
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[var(--brand-terracotta)] mt-1">
            {loading ? "—" : summary?.total_internships ?? 0}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
            Placed Students
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono-data text-[26px] font-semibold text-[var(--verified-text)]">
              {loading ? "—" : summary?.placed_students ?? 0}
            </span>
            <span className="font-mono-data text-[13px] text-[var(--text-muted)]">
              ({summary?.placement_rate ?? 0}%)
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate("/admin/verifications")}
          className="inst-card p-4 text-left hover:border-[var(--brand-terracotta)] transition-colors"
        >
          <div className="text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
            Pending Verifications
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1">
            <span className="font-mono-data text-[26px] font-semibold text-[var(--brand-terracotta)]">
              {loading ? "—" : summary?.pending_verifications ?? 0}
            </span>
            {summary?.pending_breakdown && (
              <span className="font-mono-data text-[13px] text-[var(--text-muted)] tracking-[0.03em] whitespace-nowrap">
                A:{summary.pending_breakdown.academics} R:{summary.pending_breakdown.resumes} O:{summary.pending_breakdown.offers}
              </span>
            )}
          </div>
        </button>
      </div>

      {/* Charts Row: Branch & Company */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <section className="inst-card p-5">
          <div className="mb-4">
            <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Department-wise Placements
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              Total students vs. students holding an approved placement offer tier
            </p>
          </div>
          <div className="h-[260px] min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={branches} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-stroke)" vertical={false} />
                <XAxis dataKey="branch" interval={0} angle={-25} textAnchor="end" height={44} tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={{ stroke: "var(--border-default)" }} tickLine={false} />
                <YAxis width={36} allowDecimals={false} tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "var(--chart-cursor)" }} contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} labelStyle={tooltipLabelStyle} />
                <Legend wrapperStyle={{ fontSize: "12px", color: "var(--text-secondary)" }} />
                <Bar dataKey="total_students" name="Total Students" fill="#7BA3C9" radius={[3, 3, 0, 0]} />
                <Bar dataKey="placed_students" name="Placed" fill="#73B391" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="inst-card p-5">
          <div className="mb-4">
            <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Company-wise Hiring Activity
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              Applications received vs. final selections across recruiters
            </p>
          </div>
          <div className="h-[260px] min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={companies} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-stroke)" vertical={false} />
                <XAxis
                  dataKey="company_name"
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={48}
                  tickFormatter={(v) => (v && v.length > 10 ? `${v.slice(0, 9)}…` : v)}
                  tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                  axisLine={{ stroke: "var(--border-default)" }}
                  tickLine={false}
                />
                <YAxis width={36} allowDecimals={false} tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "var(--chart-cursor)" }} contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} labelStyle={tooltipLabelStyle} />
                <Legend wrapperStyle={{ fontSize: "12px", color: "var(--text-secondary)" }} />
                <Bar dataKey="total_applications" name="Applications" fill="#D4A857" radius={[3, 3, 0, 0]} />
                <Bar dataKey="selected_count" name="Selected" fill="#D97757" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Drive Conversion Funnel + Campus Skill Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start mb-5">
        <section className="lg:col-span-5 inst-card p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
                Drive Conversion Funnel
              </h2>
              <p className="text-[13px] text-[var(--text-muted)]">
                Eligible → Applied → Shortlisted → Selected
              </p>
            </div>
          </div>

          <select
            value={selectedDriveId}
            onChange={(e) => setSelectedDriveId(e.target.value)}
            className="inst-input py-1.5 text-[13px] mb-5"
          >
            {drives.length === 0 && <option value="">No drives available</option>}
            {drives.map((d) => (
              <option key={d.Internship_ID} value={d.Internship_ID}>
                {d.Company_Name} — {d.Role} ({d.Placement_Tier})
              </option>
            ))}
          </select>

          <div className="space-y-3.5">
            {funnelStages.map((st, idx) => {
              const widthPct = Math.max(st.count > 0 ? 6 : 0, (st.count / funnelMax) * 100);
              const prevCount = idx > 0 ? funnelStages[idx - 1].count : 0;
              const conv = idx > 0 && prevCount > 0 ? Math.round((st.count / prevCount) * 100) : null;
              return (
                <div key={st.label}>
                  <div className="flex items-center justify-between text-[13px] mb-1">
                    <span className="font-medium text-[var(--text-primary)]">{st.label}</span>
                    <span className="font-mono-data text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">{st.count}</strong>
                      {conv !== null ? ` (${conv}% conv.)` : ""}
                    </span>
                  </div>
                  <div className="w-full h-5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[4px] overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{ width: `${widthPct}%`, backgroundColor: st.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Campus Skill Demand vs. Supply Gap Radar */}
        <section className="lg:col-span-7 inst-card p-5">
          <div className="mb-3">
            <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Campus Skill Demand vs. Supply Gap Radar
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              Open drive requirements (%) vs. verified student resume coverage (%) ranked by gap score
            </p>
          </div>

          {skillRadar.length === 0 ? (
            <div className="py-10 text-center text-[14px] text-[var(--text-muted)]">
              No skill gap data available yet. Ensure drives have required skills and students have verified resumes.
            </div>
          ) : (
            <>
              <div className="h-[220px] min-w-0 mb-3">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={skillRadar.slice(0, 8)} margin={{ top: 6, right: 12, left: 0, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-stroke)" vertical={false} />
                    <XAxis
                      dataKey="skill"
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={44}
                      tickFormatter={(v) => (v && v.length > 10 ? `${v.slice(0, 9)}…` : v)}
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      axisLine={{ stroke: "var(--border-default)" }}
                      tickLine={false}
                    />
                    <YAxis width={44} domain={[0, 100]} unit="%" tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "var(--chart-cursor)" }} contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} labelStyle={tooltipLabelStyle} />
                    <Legend wrapperStyle={{ fontSize: "12px", color: "var(--text-secondary)" }} />
                    <Bar dataKey="demand_pct" name="Drive Demand %" fill="#D97757" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="supply_pct" name="Verified Supply %" fill="#73B391" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto border border-[var(--border-default)] rounded-[6px]">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                      <th className="px-3 py-1.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Skill</th>
                      <th className="px-3 py-1.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right whitespace-nowrap">Demand</th>
                      <th className="px-3 py-1.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right whitespace-nowrap">Supply</th>
                      <th className="px-3 py-1.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right whitespace-nowrap">Gap Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {skillRadar.slice(0, 6).map((row) => (
                      <tr key={row.skill}>
                        <td className="px-3 py-1.5 font-medium text-[var(--text-primary)]">{row.skill}</td>
                        <td className="px-3 py-1.5 text-right font-mono-data text-[var(--text-secondary)]">
                          {row.demand_pct.toFixed(1)}% ({row.demand_count})
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono-data text-[var(--text-secondary)]">
                          {row.supply_pct.toFixed(1)}% ({row.supply_count})
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono-data font-semibold">
                          <span className={row.gap_score > 0 ? "text-[var(--brand-terracotta)]" : "text-[var(--verified-text)]"}>
                            {row.gap_score > 0 ? "+" : ""}
                            {row.gap_score.toFixed(1)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Live Automation Audit Feed */}
      <section className="inst-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Live Automation Audit Feed (MongoDB Atlas)
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              {mongoConnected
                ? "Connected — showing real-time automation and verification events."
                : "MongoDB unavailable — configure MONGO_URI to stream live audit logs."}
            </p>
          </div>
          <select
            value={auditType}
            onChange={(e) => refreshAudit(e.target.value)}
            className="inst-input w-full sm:w-auto max-w-full py-1.5 text-[13px] font-mono-data"
          >
            {AUDIT_TYPES.map((t) => (
              <option key={t || "ALL"} value={t}>
                {t || "ALL EVENT TYPES"}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : auditEvents.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">
              No audit events recorded for this filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                  <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Timestamp</th>
                  <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Event Type</th>
                  <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Actor</th>
                  <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {auditEvents.map((ev, i) => (
                  <tr key={ev.id || i} className="hover:bg-[var(--bg-elevated)]">
                    <td className="px-4 py-2.5 font-mono-data text-[13px] text-[var(--text-muted)] whitespace-nowrap">
                      {formatAuditTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className={`badge-base font-mono-data ${auditBadgeClass(ev.activity_type)}`}>
                        {ev.activity_type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono-data text-[13px] text-[var(--text-secondary)] whitespace-nowrap">
                      {ev.actor_role === "system" || !ev.actor_id ? "System" : ev.actor_role.charAt(0).toUpperCase() + ev.actor_role.slice(1)}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--text-primary)]">{ev.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </Layout>
  );
}
