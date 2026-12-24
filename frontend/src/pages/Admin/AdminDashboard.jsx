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
import { AlertCircle, Download, RefreshCw } from "lucide-react";
import Layout from "../../components/Layout";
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
  backgroundColor: "#FFFFFF",
  border: "1px solid #DDE2E9",
  borderRadius: "6px",
  fontSize: "12px",
  color: "#111827",
  boxShadow: "none",
};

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
        { label: "Eligible", count: funnel.eligible, color: "#94A3B8" },
        { label: "Applied", count: funnel.applied, color: "#4A6FA5" },
        { label: "Shortlisted", count: funnel.shortlisted, color: "#1B365D" },
        { label: "Selected", count: funnel.selected, color: "#2E7D5B" },
      ]
    : [];
  const funnelMax = Math.max(1, ...funnelStages.map((s) => s.count || 0));

  return (
    <Layout
      title="Placement Analytics Hub"
      subtitle="Campus placement metrics, conversion funnel, skill gap radar, and automation audit stream"
      requiredRole="admin"
    >
      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] text-[13px] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}

      {/* Export Toolbar */}
      <div className="inst-card px-4 py-3 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-[#475569] font-medium">Blocked Automation Guards:</span>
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
            className="inst-input w-auto py-1.5 text-[12.5px]"
          >
            <option value="applications">Applications Report</option>
            <option value="placements">Selected Placements</option>
            <option value="eligibility">Drive Eligibility Matrix</option>
          </select>
          <button
            type="button"
            disabled={exporting === "csv"}
            onClick={() => handleExport("csv")}
            className="inst-btn-secondary py-1.5 px-3 text-[12.5px]"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            {exporting === "csv" ? "Exporting..." : "CSV"}
          </button>
          <button
            type="button"
            disabled={exporting === "pdf"}
            onClick={() => handleExport("pdf")}
            className="inst-btn-primary py-1.5 px-3 text-[12.5px]"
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
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Total Students
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#111827] mt-1">
            {loading ? "—" : summary?.total_students ?? 0}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Active Drives
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#1B365D] mt-1">
            {loading ? "—" : summary?.total_internships ?? 0}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Placed Students
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono-data text-[26px] font-semibold text-[#166534]">
              {loading ? "—" : summary?.placed_students ?? 0}
            </span>
            <span className="font-mono-data text-[12.5px] text-[#64748B]">
              ({summary?.placement_rate ?? 0}%)
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate("/admin/verifications")}
          className="inst-card p-4 text-left hover:border-[#1B365D] transition-colors"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Pending Verifications
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono-data text-[26px] font-semibold text-[#8C2D19]">
              {loading ? "—" : summary?.pending_verifications ?? 0}
            </span>
            {summary?.pending_breakdown && (
              <span className="font-mono-data text-[11px] text-[#64748B]">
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
            <h2 className="text-[15px] font-semibold text-[#111827]">
              Department-wise Placements
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Total students vs. students holding an approved placement offer tier
            </p>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branches} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="branch" tick={{ fill: "#475569", fontSize: 12 }} axisLine={{ stroke: "#DDE2E9" }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="total_students" name="Total Students" fill="#1B365D" radius={[3, 3, 0, 0]} />
                <Bar dataKey="placed_students" name="Placed" fill="#2E7D5B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="inst-card p-5">
          <div className="mb-4">
            <h2 className="text-[15px] font-semibold text-[#111827]">
              Company-wise Hiring Activity
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Applications received vs. final selections across recruiters
            </p>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={companies} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="company_name" tick={{ fill: "#475569", fontSize: 11 }} axisLine={{ stroke: "#DDE2E9" }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="total_applications" name="Applications" fill="#4A6FA5" radius={[3, 3, 0, 0]} />
                <Bar dataKey="selected_count" name="Selected" fill="#8C2D19" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Drive Conversion Funnel + Campus Skill Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
        <section className="lg:col-span-5 inst-card p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Drive Conversion Funnel
              </h2>
              <p className="text-[12px] text-[#64748B]">
                Eligible -&gt; Applied -&gt; Shortlisted -&gt; Selected
              </p>
            </div>
          </div>

          <select
            value={selectedDriveId}
            onChange={(e) => setSelectedDriveId(e.target.value)}
            className="inst-input py-1.5 text-[12.5px] mb-5"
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
                  <div className="flex items-center justify-between text-[12.5px] mb-1">
                    <span className="font-medium text-[#111827]">{st.label}</span>
                    <span className="font-mono-data text-[#475569]">
                      <strong className="text-[#111827]">{st.count}</strong>
                      {conv !== null ? ` (${conv}% conv.)` : ""}
                    </span>
                  </div>
                  <div className="w-full h-5 bg-[#EEF2F6] border border-[#DDE2E9] rounded-[4px] overflow-hidden">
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
            <h2 className="text-[15px] font-semibold text-[#111827]">
              Campus Skill Demand vs. Supply Gap Radar
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Open drive requirements (%) vs. verified student resume coverage (%) ranked by gap score
            </p>
          </div>

          {skillRadar.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#64748B]">
              No skill gap data available yet. Ensure drives have required skills and students have verified resumes.
            </div>
          ) : (
            <>
              <div className="h-[210px] mb-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={skillRadar.slice(0, 8)} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="skill" tick={{ fill: "#475569", fontSize: 11 }} axisLine={{ stroke: "#DDE2E9" }} tickLine={false} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fill: "#475569", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="demand_pct" name="Drive Demand %" fill="#1B365D" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="supply_pct" name="Verified Supply %" fill="#2E7D5B" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto border border-[#DDE2E9] rounded-[6px]">
                <table className="w-full text-left border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                      <th className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Skill</th>
                      <th className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Demand</th>
                      <th className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Supply</th>
                      <th className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Gap Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {skillRadar.slice(0, 6).map((row) => (
                      <tr key={row.skill}>
                        <td className="px-3 py-1.5 font-medium text-[#111827]">{row.skill}</td>
                        <td className="px-3 py-1.5 text-right font-mono-data text-[#475569]">
                          {row.demand_pct.toFixed(1)}% ({row.demand_count})
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono-data text-[#475569]">
                          {row.supply_pct.toFixed(1)}% ({row.supply_count})
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono-data font-semibold">
                          <span className={row.gap_score > 0 ? "text-[#8C2D19]" : "text-[#166534]"}>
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
        <div className="px-5 py-3.5 border-b border-[#DDE2E9] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[#111827]">
              Live Automation Audit Feed (MongoDB Atlas)
            </h2>
            <p className="text-[12px] text-[#64748B]">
              {mongoConnected
                ? "Connected — showing real-time automation and verification events."
                : "MongoDB unavailable — configure MONGO_URI to stream live audit logs."}
            </p>
          </div>
          <select
            value={auditType}
            onChange={(e) => refreshAudit(e.target.value)}
            className="inst-input w-auto py-1.5 text-[12.5px] font-mono-data"
          >
            {AUDIT_TYPES.map((t) => (
              <option key={t || "ALL"} value={t}>
                {t || "ALL EVENT TYPES"}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          {auditEvents.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">
              No audit events recorded for this filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                  <th className="px-4 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Timestamp</th>
                  <th className="px-4 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Event Type</th>
                  <th className="px-4 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Actor</th>
                  <th className="px-4 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {auditEvents.map((ev, i) => (
                  <tr key={ev.id || i} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2.5 font-mono-data text-[12px] text-[#64748B] whitespace-nowrap">
                      {formatAuditTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className={`badge-base font-mono-data ${auditBadgeClass(ev.activity_type)}`}>
                        {ev.activity_type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono-data text-[12px] text-[#475569] whitespace-nowrap">
                      {ev.actor_role}#{ev.actor_id ?? "0"}
                    </td>
                    <td className="px-4 py-2.5 text-[#111827]">{ev.summary}</td>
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
