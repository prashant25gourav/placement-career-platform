import React, { useEffect, useState } from "react";
import { AlertCircle, Search, X } from "lucide-react";
import Layout from "../../components/Layout";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";
import { ALLOWED_BRANCHES } from "../../constants/branches";

function tierBadge(tier) {
  if (tier === "Super Dream") return "tier-super-dream";
  if (tier === "Dream") return "tier-dream";
  if (tier === "Standard") return "tier-standard";
  return "badge-neutral";
}

function countSkills(raw) {
  if (!raw) return 0;
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean).length;
}

export default function StudentDirectory() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    branch: "ALL",
    batch_year: "",
    min_cgpa: "",
    max_backlogs: "",
    tier: "all",
  });

  const loadStudents = async (activeFilters = filters) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getStudents(activeFilters);
      setStudents(res.data || []);
    } catch (err) {
      setError(err.message || "Failed to load student directory.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents(filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyFilters = (e) => {
    e.preventDefault();
    loadStudents(filters);
  };

  const handleReset = () => {
    const clean = {
      search: "",
      branch: "ALL",
      batch_year: "",
      min_cgpa: "",
      max_backlogs: "",
      tier: "all",
    };
    setFilters(clean);
    loadStudents(clean);
  };

  return (
    <Layout
      title="Talent Directory"
      subtitle="Faceted search across verified student academic records, skills, and placement tiers"
      requiredRole="admin"
    >
      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5] text-[14px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadStudents(filters)}
              className="inst-btn-secondary py-1 px-2.5 text-xs"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[#FCA5A5] hover:text-[#F5F4EF]"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Faceted Filter Bar */}
      <form onSubmit={handleApplyFilters} className="inst-card p-4 mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">
            Keyword (Name, USN, Skill)
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#95938A] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="e.g., 1RN22CS, Python"
              className="inst-input pl-9 py-1.5 text-[14px]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">Branch</label>
          <select
            value={filters.branch}
            onChange={(e) => setFilters({ ...filters, branch: e.target.value })}
            className="inst-input py-1.5 text-[14px]"
          >
            <option value="ALL">All</option>
            {ALLOWED_BRANCHES.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">Batch</label>
          <input
            type="number"
            value={filters.batch_year}
            onChange={(e) => setFilters({ ...filters, batch_year: e.target.value })}
            placeholder="2026"
            className="inst-input py-1.5 text-[14px] font-mono-data"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">Min CGPA</label>
          <input
            type="number"
            step="0.1"
            min="0"
            max="10"
            value={filters.min_cgpa}
            onChange={(e) => setFilters({ ...filters, min_cgpa: e.target.value })}
            placeholder="7.5"
            className="inst-input py-1.5 text-[14px] font-mono-data"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">Max Backlogs</label>
          <input
            type="number"
            min="0"
            value={filters.max_backlogs}
            onChange={(e) => setFilters({ ...filters, max_backlogs: e.target.value })}
            placeholder="0"
            className="inst-input py-1.5 text-[14px] font-mono-data"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">Offer Tier</label>
          <select
            value={filters.tier}
            onChange={(e) => setFilters({ ...filters, tier: e.target.value })}
            className="inst-input py-1.5 text-[14px]"
          >
            <option value="all">All Tiers</option>
            <option value="unplaced">Unplaced</option>
            <option value="Standard">Standard</option>
            <option value="Dream">Dream</option>
            <option value="Super Dream">Super Dream</option>
          </select>
        </div>

        <div className="flex gap-2">
          <button type="submit" className="inst-btn-primary py-1.5 px-3 text-[14px] flex-1">
            Filter
          </button>
          <button type="button" onClick={handleReset} className="inst-btn-secondary py-1.5 px-3 text-[14px]">
            Reset
          </button>
        </div>
      </form>

      <div className="text-xs text-[#95938A] mb-2">
        Showing <strong className="font-mono-data text-[#F5F4EF]">{students.length}</strong> student record(s)
      </div>

      {/* Table */}
      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={6} cols={7} />
          ) : students.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[#95938A]">No students match the selected filters.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">USN</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Student</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Branch / Batch</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">CGPA</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Backlogs</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Skills</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Offer Tier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E2E2B]">
                {students.map((s) => {
                  const skillsCount = countSkills(s.Skills);
                  const tierLabel = s.Highest_Offer_Tier && s.Highest_Offer_Tier !== "None" ? s.Highest_Offer_Tier : "Unplaced";
                  return (
                    <tr key={s.Student_ID} className="hover:bg-[#262624]">
                      <td className="px-4 py-3 font-mono-data text-xs font-medium text-[#D97757] whitespace-nowrap">
                        {s.USN || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#F5F4EF]">{s.Name}</div>
                        <div className="text-[12px] text-[#95938A]">{s.Email}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-[#F5F4EF]">{s.Dept}</span>
                        <span className="font-mono-data text-[12px] text-[#95938A] ml-2">{s.Batch_Year || "—"}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data font-semibold text-[#F5F4EF]">
                        {s.CGPA != null ? Number(s.CGPA).toFixed(2) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-[#B4B2A8]">
                        {s.Active_Backlogs ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs text-[#B4B2A8]">
                        {skillsCount}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`badge-base ${tierBadge(s.Highest_Offer_Tier)}`}>
                          {tierLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Layout>
  );
}
