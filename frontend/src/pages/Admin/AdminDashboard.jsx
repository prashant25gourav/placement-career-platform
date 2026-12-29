import { useEffect, useState } from "react";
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
import {
  AlertCircle,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";
import { useTheme } from "../../context/ThemeContext";
import { useToast } from "../../context/ToastContext";
import { formatTierLabel } from "../../constants/branches";

const AUDIT_TYPES = [
  "",
  "ELIGIBILITY_RECOMPUTED",
  "DUPLICATE_BLOCKED",
  "TIER_POLICY_BLOCKED",
  "ACADEMIC_VERIFIED",
  "RESUME_PARSED",
  "RESUME_VERIFIED",
  "APPLICATION_SUBMITTED",
  "APPLICATION_STATUS_UPDATED",
  "DECISION_OVERRIDE",
  "SLOTS_ALLOCATED",
  "OFFER_APPROVED",
  "BROADCAST_SENT",
  "ADMIN_PROVISIONED",
  "ADMIN_UPDATED",
];

const AUDIT_META = {
  ELIGIBILITY_RECOMPUTED: { label: "Eligibility Synced", dot: "var(--dot-ochre)" },
  RESUME_VERIFIED: { label: "Resume Verified", dot: "var(--dot-sage)" },
  ACADEMIC_VERIFIED: { label: "Academic Verified", dot: "var(--dot-sage)" },
  OFFER_APPROVED: { label: "Offer Approved", dot: "var(--dot-sage)" },
  SLOTS_ALLOCATED: { label: "Slots Allocated", dot: "var(--brand-terracotta)" },
  DUPLICATE_BLOCKED: { label: "Duplicate Blocked", dot: "var(--dot-rose)" },
  TIER_POLICY_BLOCKED: { label: "Tier Policy Blocked", dot: "var(--dot-rose)" },
  DECISION_OVERRIDE: { label: "Decision Override", dot: "var(--brand-terracotta)" },
  APPLICATION_STATUS_UPDATED: { label: "Application Updated", dot: "var(--dot-ochre)" },
  APPLICATION_SUBMITTED: { label: "Application Submitted", dot: "var(--text-muted)" },
  RESUME_PARSED: { label: "Resume Parsed", dot: "var(--text-muted)" },
  BROADCAST_SENT: { label: "Broadcast Sent", dot: "var(--dot-ochre)" },
  ADMIN_PROVISIONED: { label: "Admin Provisioned", dot: "var(--dot-sage)" },
  ADMIN_UPDATED: { label: "Admin Updated", dot: "var(--dot-ochre)" },
};

function formatAuditEvent(type) {
  if (!type) return { label: "Event", dot: "var(--text-muted)" };
  if (AUDIT_META[type]) return AUDIT_META[type];
  const label = type
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
  return { label, dot: "var(--text-muted)" };
}

function formatAuditTime(ts) {
  if (!ts) return "-";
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
  borderRadius: "10px",
  fontSize: "13px",
  color: "var(--text-primary)",
  boxShadow: "none",
};
const tooltipItemStyle = { color: "var(--text-primary)" };
const tooltipLabelStyle = { color: "var(--text-secondary)", fontWeight: 500, marginBottom: "2px" };

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [branches, setBranches] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [companyScope, setCompanyScope] = useState("top10"); // "top10" | "all"
  const [skillRadar, setSkillRadar] = useState([]);
  const [skillScope, setSkillScope] = useState("top10"); // "top10" | "all"
  const [skillView, setSkillView] = useState("chart"); // "chart" | "table"
  const [drives, setDrives] = useState([]);
  const [selectedDriveId, setSelectedDriveId] = useState("");
  const [funnel, setFunnel] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [mongoConnected, setMongoConnected] = useState(true);
  const [auditType, setAuditType] = useState("");
  const [exportType, setExportType] = useState("applications");
  const [exporting, setExporting] = useState("");
  const [loading, setLoading] = useState(true);
  const [auditLoading, setAuditLoading] = useState(true);
  const [error, setError] = useState("");

  const palette = {
    baseline: theme === "light" ? "#B8B3A8" : "#5E5C56",
    demand: "#D97757",
    verified: "#63A884",
    shortlisted: "#D4A359",
  };

  const loadAuditFeed = async (typeVal = auditType, force = false) => {
    setAuditLoading(true);
    try {
      const auRes = await api.getAuditFeed(
        { limit: 30, activity_type: typeVal },
        force ? { force: true } : {}
      );
      setAuditEvents((auRes.data && auRes.data.events) || []);
      setMongoConnected(Boolean(auRes.data && auRes.data.mongo_connected));
    } catch {
      setMongoConnected(false);
    } finally {
      setAuditLoading(false);
    }
  };

  const loadDashboard = async (force = false) => {
    const opts = force ? { force: true } : {};
    setLoading(true);
    setError("");

    // Fetch MongoDB audit feed independently so MySQL KPIs & charts render immediately
    loadAuditFeed(auditType, force);

    try {
      const [sumRes, brRes, coRes, srRes, drRes] = await Promise.all([
        api.analyticsSummary(null, opts),
        api.analyticsBranchBreakdown(opts),
        api.analyticsCompanyBreakdown(opts),
        api.analyticsSkillRadar(50, opts),
        api.getInternships(opts),
      ]);
      setSummary(sumRes.data || null);
      setBranches((brRes.data && brRes.data.breakdown) || []);
      setCompanies((coRes.data && coRes.data.breakdown) || []);
      setSkillRadar(srRes.data || []);
      const driveList = drRes.data || [];
      setDrives(driveList);
      if (!selectedDriveId && driveList.length > 0) {
        setSelectedDriveId(String(driveList[0].Internship_ID));
      }
    } catch (err) {
      setError(err.message || "Failed to load placement analytics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard(false);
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
    await loadAuditFeed(typeVal, true);
  };

  const handleExport = async (format) => {
    setExporting(format);
    setError("");
    try {
      await api.exportAnalyticsReport(format, exportType);
      toast.success(`Exported ${exportType} report (${format.toUpperCase()}).`);
    } catch (err) {
      const msg = err.message || "Report export failed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setExporting("");
    }
  };

  const funnelStages = funnel
    ? [
        { label: "Eligible", count: funnel.eligible, color: palette.baseline },
        { label: "Applied", count: funnel.applied, color: palette.demand },
        { label: "Shortlisted", count: funnel.shortlisted, color: palette.shortlisted },
        { label: "Selected", count: funnel.selected, color: palette.verified },
      ]
    : [];
  const funnelMax = Math.max(1, ...funnelStages.map((s) => s.count || 0));
  const overallConv =
    funnel && Math.max(funnel.eligible || 0, funnel.applied || 0, funnel.selected || 0) > 0
      ? Math.min(
          100,
          (funnel.selected /
            Math.max(funnel.eligible || 0, funnel.applied || 0, funnel.selected || 0)) *
            100
        ).toFixed(1)
      : "0.0";

  const kpiCards = [
    {
      label: "Total Students",
      icon: Users,
      value: loading ? "-" : summary?.total_students ?? 0,
      meta: "Directory",
      to: "/admin/students",
    },
    {
      label: "Active Drives",
      icon: Briefcase,
      value: loading ? "-" : summary?.total_internships ?? 0,
      meta: "Manage",
      to: "/admin/drives",
    },
    {
      label: "Placed Students",
      icon: CheckCircle2,
      value: loading ? "-" : summary?.placed_students ?? 0,
      meta: `${summary?.placement_rate ?? 0}% placed`,
      to: "/admin/students?filter=placed",
    },
    {
      label: "Pending Verifications",
      icon: ShieldAlert,
      value: loading ? "-" : summary?.pending_verifications ?? 0,
      meta: summary?.pending_breakdown
        ? `A:${summary.pending_breakdown.academics} · R:${summary.pending_breakdown.resumes} · O:${summary.pending_breakdown.offers}`
        : "Review",
      monoMeta: Boolean(summary?.pending_breakdown),
      to: "/admin/verifications",
    },
  ];

  return (
    <Layout
      title="Placement Analytics"
      requiredRole="admin"
      headerActions={
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Report type"
            value={exportType}
            onChange={(e) => setExportType(e.target.value)}
            className="inst-input w-auto py-2 pl-4 pr-8 text-[14.5px] rounded-full bg-[var(--bg-surface)] border-[var(--border-strong)]"
          >
            <option value="applications">Applications Report</option>
            <option value="placements">Selected Placements</option>
            <option value="eligibility">Drive Eligibility Matrix</option>
          </select>
          <button
            type="button"
            disabled={exporting === "csv"}
            onClick={() => handleExport("csv")}
            className="inline-flex items-center gap-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-full px-4 py-2 text-[14.5px] font-medium transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            {exporting === "csv" ? "Exporting..." : "CSV"}
          </button>
          <button
            type="button"
            disabled={exporting === "pdf"}
            onClick={() => handleExport("pdf")}
            className="inst-btn-primary px-4 py-2 text-[14.5px]"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} />
            {exporting === "pdf" ? "Exporting..." : "PDF"}
          </button>
          <button
            type="button"
            onClick={() => loadDashboard(true)}
            aria-label="Refresh metrics"
            title="Refresh metrics"
            className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} strokeWidth={1.75} />
          </button>
        </div>
      }
    >
      {/* Calm Feedback Banner */}
      {error && (
        <div className="px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 border-l-[var(--dot-rose)] text-[14.5px] text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadDashboard(true)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* 4-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => navigate(card.to)}
              className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-5 text-left transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
                  <Icon className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                  <span>{card.label}</span>
                </span>
                <ArrowUpRight
                  className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0"
                  strokeWidth={1.75}
                />
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-2">
                <span className="font-serif-display text-[40px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                  {card.value}
                </span>
                <span
                  className={`text-[14px] text-[var(--text-muted)] whitespace-nowrap ${
                    card.monoMeta ? "font-mono-data" : ""
                  }`}
                >
                  {card.meta}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Row 1: Branch & Company Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6">
          <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)] mb-4">
            Department-wise Placements
          </h2>
          <div className="h-[260px] min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={branches} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
                <XAxis
                  dataKey="branch"
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={44}
                  tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                  axisLine={{ stroke: "var(--border-default)" }}
                  tickLine={false}
                />
                <YAxis
                  width={36}
                  allowDecimals={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "var(--chart-cursor)" }}
                  contentStyle={tooltipStyle}
                  itemStyle={tooltipItemStyle}
                  labelStyle={tooltipLabelStyle}
                />
                <Legend wrapperStyle={{ fontSize: "13px", color: "var(--text-secondary)" }} />
                <Bar dataKey="total_students" name="Total Students" fill={palette.baseline} radius={[4, 4, 0, 0]} />
                <Bar dataKey="placed_students" name="Placed" fill={palette.verified} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Company-wise Hiring Activity
            </h2>
            {companies.length > 10 && (
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)]">
                {[
                  { id: "top10", label: "Top 10" },
                  { id: "all", label: `All (${companies.length})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCompanyScope(opt.id)}
                    className={`px-3 py-1 rounded-full text-[13.5px] font-medium transition-colors ${
                      companyScope === opt.id
                        ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {(() => {
            const sortedCompanies = [...companies].sort(
              (a, b) =>
                Number(b.selected_count || 0) - Number(a.selected_count || 0) ||
                Number(b.total_applications || 0) - Number(a.total_applications || 0)
            );
            const chartCompanies =
              companyScope === "top10" ? sortedCompanies.slice(0, 10) : sortedCompanies;
            if (companyScope === "all") {
              const dynamicHeight = Math.max(260, chartCompanies.length * 36);
              return (
                <div className="max-h-[360px] overflow-y-auto overscroll-y-contain pr-1 min-w-0">
                  <div style={{ height: `${dynamicHeight}px` }} className="w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={chartCompanies}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" horizontal={false} />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                          axisLine={{ stroke: "var(--border-default)" }}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="company_name"
                          width={120}
                          tickFormatter={(v) => (v && v.length > 16 ? `${v.slice(0, 15)}…` : v)}
                          tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "var(--chart-cursor)" }}
                          contentStyle={tooltipStyle}
                          itemStyle={tooltipItemStyle}
                          labelStyle={tooltipLabelStyle}
                        />
                        <Legend wrapperStyle={{ fontSize: "13px", color: "var(--text-secondary)" }} />
                        <Bar dataKey="total_applications" name="Applications" fill={palette.baseline} radius={[0, 4, 4, 0]} />
                        <Bar dataKey="selected_count" name="Selected" fill={palette.demand} radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            }
            return (
              <div className="h-[260px] min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={chartCompanies} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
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
                    <YAxis
                      width={36}
                      allowDecimals={false}
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--chart-cursor)" }}
                      contentStyle={tooltipStyle}
                      itemStyle={tooltipItemStyle}
                      labelStyle={tooltipLabelStyle}
                    />
                    <Legend wrapperStyle={{ fontSize: "13px", color: "var(--text-secondary)" }} />
                    <Bar dataKey="total_applications" name="Applications" fill={palette.baseline} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="selected_count" name="Selected" fill={palette.demand} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })()}
        </section>
      </div>

      {/* Row 2: Drive Conversion Funnel + Skill Demand vs. Supply Gap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6 flex flex-col">
          <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)] mb-4">
            Drive Conversion Funnel
          </h2>

          <select
            aria-label="Select drive for funnel"
            value={selectedDriveId}
            onChange={(e) => setSelectedDriveId(e.target.value)}
            className="inst-input py-2 text-[14.5px] mb-5"
          >
            {drives.length === 0 && <option value="">No drives available</option>}
            {drives.map((d) => (
              <option key={d.Internship_ID} value={d.Internship_ID}>
                {d.Company_Name} - {d.Role} ({formatTierLabel(d.Placement_Tier, true)})
              </option>
            ))}
          </select>

          <div className="space-y-4">
            {funnelStages.map((st, idx) => {
              const widthPct = Math.max(st.count > 0 ? 6 : 0, (st.count / funnelMax) * 100);
              const prevCount = idx > 0 ? funnelStages[idx - 1].count : 0;
              const conv = idx > 0 && prevCount > 0 ? Math.round((st.count / prevCount) * 100) : null;
              return (
                <div key={st.label}>
                  <div className="flex items-center justify-between text-[14.5px] mb-1.5">
                    <span className="font-medium text-[var(--text-primary)]">{st.label}</span>
                    <span className="font-mono-data text-[14px] text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">{st.count}</span>
                      {conv !== null ? ` (${conv}%)` : ""}
                    </span>
                  </div>
                  <div className="w-full h-3.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${widthPct}%`, backgroundColor: st.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-auto pt-4 border-t border-[var(--border-default)] flex items-center justify-between text-[14.5px]">
            <span className="text-[var(--text-secondary)]">Overall Conversion</span>
            <span className="font-mono-data font-medium text-[var(--text-primary)]">
              {overallConv}%
              {funnel ? ` (${funnel.selected}/${funnel.eligible})` : ""}
            </span>
          </div>
        </section>

        <section className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Skill Demand vs. Supply Gap
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {skillView === "chart" && skillRadar.length > 10 && (
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)]">
                  {[
                    { id: "top10", label: "Top 10" },
                    { id: "all", label: `All (${skillRadar.length})` },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSkillScope(opt.id)}
                      className={`px-3 py-1 rounded-full text-[13.5px] font-medium transition-colors ${
                        skillScope === opt.id
                          ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)]">
                {[
                  { id: "chart", label: "Chart" },
                  { id: "table", label: "Table" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSkillView(tab.id)}
                    className={`px-3.5 py-1 rounded-full text-[13.5px] font-medium transition-colors ${
                      skillView === tab.id
                        ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {skillRadar.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex items-center justify-center text-center text-[14.5px] text-[var(--text-muted)]">
              No skill gap data available yet.
            </div>
          ) : skillView === "chart" ? (
            (() => {
              const sortedSkills = [...skillRadar].sort(
                (a, b) =>
                  Number(b.demand_pct || 0) - Number(a.demand_pct || 0) ||
                  Number(b.gap_score || 0) - Number(a.gap_score || 0)
              );
              const chartSkills =
                skillScope === "top10" ? sortedSkills.slice(0, 10) : sortedSkills;
              if (skillScope === "all") {
                const dynamicHeight = Math.max(260, chartSkills.length * 36);
                return (
                  <div className="flex-1 max-h-[360px] overflow-y-auto overscroll-y-contain pr-1 min-w-0">
                    <div style={{ height: `${dynamicHeight}px` }} className="w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <BarChart
                          data={chartSkills}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" horizontal={false} />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            unit="%"
                            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                            axisLine={{ stroke: "var(--border-default)" }}
                            tickLine={false}
                          />
                          <YAxis
                            type="category"
                            dataKey="skill"
                            width={110}
                            tickFormatter={(v) => (v && v.length > 14 ? `${v.slice(0, 13)}…` : v)}
                            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: "var(--chart-cursor)" }}
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Legend wrapperStyle={{ fontSize: "13px", color: "var(--text-secondary)" }} />
                          <Bar dataKey="demand_pct" name="Drive Demand %" fill={palette.demand} radius={[0, 4, 4, 0]} />
                          <Bar dataKey="supply_pct" name="Verified Supply %" fill={palette.verified} radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                );
              }
              return (
                <div className="flex-1 min-h-[280px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={chartSkills} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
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
                      <YAxis
                        width={44}
                        domain={[0, 100]}
                        unit="%"
                        tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--chart-cursor)" }}
                        contentStyle={tooltipStyle}
                        itemStyle={tooltipItemStyle}
                        labelStyle={tooltipLabelStyle}
                      />
                      <Legend wrapperStyle={{ fontSize: "13px", color: "var(--text-secondary)" }} />
                      <Bar dataKey="demand_pct" name="Drive Demand %" fill={palette.demand} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="supply_pct" name="Verified Supply %" fill={palette.verified} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              );
            })()
          ) : (
            <div className="flex-1 max-h-[300px] overflow-auto overscroll-y-contain border border-[var(--border-default)] rounded-xl">
              <table className="w-full text-left border-collapse text-[14.5px]">
                <thead className="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                  <tr>
                    <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)]">Skill</th>
                    <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)] text-right">Demand</th>
                    <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)] text-right">Supply</th>
                    <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)] text-right">Gap Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {skillRadar.map((row) => (
                    <tr key={row.skill} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">{row.skill}</td>
                      <td className="px-4 py-2.5 text-right font-mono-data text-[14px] text-[var(--text-secondary)]">
                        {row.demand_pct.toFixed(1)}% ({row.demand_count})
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-data text-[14px] text-[var(--text-secondary)]">
                        {row.supply_pct.toFixed(1)}% ({row.supply_count})
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-data text-[14px] font-medium">
                        <span
                          style={{
                            color: row.gap_score > 0 ? "var(--brand-terracotta)" : "var(--dot-sage)",
                          }}
                        >
                          {row.gap_score > 0 ? "+" : ""}
                          {row.gap_score.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Automation Audit Feed */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Automation Audit Feed
            </h2>
            <span className="status-pill text-[13.5px]">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  backgroundColor: mongoConnected ? "var(--dot-sage)" : "var(--dot-rose)",
                }}
              />
              <span>{mongoConnected ? "Live" : "Offline"}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
              {summary ? summary.blocked_duplicates : 0} Duplicate
            </span>
            <span className="px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
              {summary ? summary.blocked_tier_policy : 0} Tier Policy
            </span>
            <span className="px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
              {summary ? summary.total_interviews_scheduled : 0} Slots
            </span>
            <select
              aria-label="Filter audit events"
              value={auditType}
              onChange={(e) => refreshAudit(e.target.value)}
              className="inst-input w-full sm:w-auto py-1.5 pl-3.5 pr-8 text-[14px] rounded-full"
            >
              {AUDIT_TYPES.map((t) => (
                <option key={t || "ALL"} value={t}>
                  {t ? formatAuditEvent(t).label : "All Events"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="max-h-[360px] overflow-y-auto overscroll-y-contain pr-1">
          {auditLoading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : auditEvents.length === 0 ? (
            <div className="px-6 py-10 text-center text-[14.5px] text-[var(--text-muted)]">
              No audit events recorded for this filter.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-default)]">
              {auditEvents.map((ev, i) => {
                const meta = formatAuditEvent(ev.activity_type);
                const actorLabel =
                  ev.actor_role === "system" || !ev.actor_id
                    ? "System"
                    : ev.actor_role.charAt(0).toUpperCase() + ev.actor_role.slice(1);
                return (
                  <div
                    key={ev.id || i}
                    className="px-6 py-3.5 hover:bg-[var(--bg-elevated)]/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="status-pill text-[13.5px]">
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta.dot }}
                          />
                          <span>{meta.label}</span>
                        </span>
                        <span className="text-[14px] text-[var(--text-muted)]">
                          {actorLabel}
                        </span>
                      </div>
                      <p className="text-[14.5px] text-[var(--text-primary)] leading-snug">
                        {ev.summary}
                      </p>
                    </div>
                    <span className="font-mono-data text-[14px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                      {formatAuditTime(ev.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </Layout>
  );
}
