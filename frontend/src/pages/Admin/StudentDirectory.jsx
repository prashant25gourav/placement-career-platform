import React, { useEffect, useState } from "react";
import { AlertCircle, Search } from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";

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
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] text-[13px] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}

      {/* Faceted Filter Bar */}
      <form onSubmit={handleApplyFilters} className="inst-card p-4 mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
            Keyword (Name, USN, Skill)
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="e.g., 1RN22CS, Python"
              className="inst-input pl-8 py-1.5 text-[13px]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Branch</label>
          <select
            value={filters.branch}
            onChange={(e) => setFilters({ ...filters, branch: e.target.value })}
            className="inst-input py-1.5 text-[13px]"
          >
            <option value="ALL">All</option>
            <option value="CSE">CSE</option>
            <option value="ISE">ISE</option>
            <option value="AIML">AIML</option>
            <option value="DS">DS</option>
            <option value="ECE">ECE</option>
            <option value="CSE-CY">CSE-CY</option>
          </select>
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Batch</label>
          <input
            type="number"
            value={filters.batch_year}
            onChange={(e) => setFilters({ ...filters, batch_year: e.target.value })}
            placeholder="2026"
            className="inst-input py-1.5 text-[13px] font-mono-data"
          />
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Min CGPA</label>
          <input
            type="number"
            step="0.1"
            min="0"
            max="10"
            value={filters.min_cgpa}
            onChange={(e) => setFilters({ ...filters, min_cgpa: e.target.value })}
            placeholder="7.5"
            className="inst-input py-1.5 text-[13px] font-mono-data"
          />
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Max BL / Tier</label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min="0"
              value={filters.max_backlogs}
              onChange={(e) => setFilters({ ...filters, max_backlogs: e.target.value })}
              placeholder="BL"
              className="inst-input w-14 py-1.5 text-[13px] font-mono-data"
            />
            <select
              value={filters.tier}
              onChange={(e) => setFilters({ ...filters, tier: e.target.value })}
              className="inst-input py-1.5 text-[12px]"
            >
              <option value="all">All</option>
              <option value="unplaced">None</option>
              <option value="Standard">Standard</option>
              <option value="Dream">Dream</option>
              <option value="Super Dream">Super Dream</option>
            </select>
          </div>
        </div>

        <div className="flex gap-2">
          <button type="submit" className="inst-btn-primary py-1.5 px-3 text-[13px] flex-1">
            Filter
          </button>
          <button type="button" onClick={handleReset} className="inst-btn-secondary py-1.5 px-2.5 text-[12.5px]">
            Reset
          </button>
        </div>
      </form>

      <div className="text-[12.5px] text-[#64748B] mb-2">
        Showing <strong className="font-mono-data text-[#111827]">{students.length}</strong> student record(s)
      </div>

      {/* Table */}
      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">Loading students...</div>
          ) : students.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">No students match the selected filters.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">USN</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Student</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Branch / Batch</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">CGPA</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Backlogs</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Skills</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Offer Tier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {students.map((s) => {
                  const skillsCount = countSkills(s.Skills);
                  const tierLabel = s.Highest_Offer_Tier && s.Highest_Offer_Tier !== "None" ? s.Highest_Offer_Tier : "Unplaced";
                  return (
                    <tr key={s.Student_ID} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono-data text-[12.5px] font-medium text-[#1B365D] whitespace-nowrap">
                        {s.USN || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111827]">{s.Name}</div>
                        <div className="text-[12px] text-[#64748B]">{s.Email}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-[#111827]">{s.Dept}</span>
                        <span className="font-mono-data text-[12px] text-[#64748B] ml-2">{s.Batch_Year || "—"}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data font-semibold text-[#111827]">
                        {s.CGPA != null ? Number(s.CGPA).toFixed(2) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-[#475569]">
                        {s.Active_Backlogs ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-[12.5px] text-[#475569]">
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
