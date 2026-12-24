import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Download } from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";

function statusBadge(status) {
  if (status === "Selected") return "badge-verified";
  if (status === "Rejected") return "badge-danger";
  if (status === "Interview") return "badge-warning";
  return "badge-neutral";
}

function tierBadge(tier) {
  if (tier === "Super Dream") return "tier-super-dream";
  if (tier === "Dream") return "tier-dream";
  if (tier === "Standard") return "tier-standard";
  return "tier-internship";
}

export default function VerifyApplications() {
  const [applications, setApplications] = useState([]);
  const [drives, setDrives] = useState([]);
  const [driveFilter, setDriveFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [banner, setBanner] = useState(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [appRes, drRes] = await Promise.all([api.getApplications(), api.getInternships()]);
      setApplications(appRes.data || []);
      setDrives(drRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = useMemo(() => {
    return applications
      .filter((a) => {
        if (driveFilter && String(a.Internship_ID) !== String(driveFilter)) return false;
        if (stageFilter !== "ALL" && a.Status !== stageFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const diff = Number(b.Resume_Match_Score || 0) - Number(a.Resume_Match_Score || 0);
        if (diff !== 0) return diff;
        return Number(b.CGPA || 0) - Number(a.CGPA || 0);
      });
  }, [applications, driveFilter, stageFilter]);

  const handleStageChange = async (appId, newStatus) => {
    setUpdatingId(appId);
    setBanner(null);
    try {
      await api.updateApplicationStatus({ app_id: appId, status: newStatus });
      setBanner({
        type: "success",
        message: `Application #${appId} moved to '${newStatus === "Interview" ? "Shortlisted" : newStatus}'.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <Layout
      title="Application Review"
      subtitle="Applications sorted by Resume Match Score and CGPA with stage transitions"
      requiredRole="admin"
    >
      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-center gap-2 ${
            banner.type === "error"
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
          }`}
        >
          {banner.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Filters */}
      <div className="inst-card p-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={driveFilter}
            onChange={(e) => setDriveFilter(e.target.value)}
            className="inst-input w-auto py-1.5 text-[13px]"
          >
            <option value="">All Drives</option>
            {drives.map((d) => (
              <option key={d.Internship_ID} value={d.Internship_ID}>
                {d.Company_Name} — {d.Role}
              </option>
            ))}
          </select>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="inst-input w-auto py-1.5 text-[13px]"
          >
            <option value="ALL">All Stages</option>
            <option value="Applied">Applied</option>
            <option value="Interview">Shortlisted (Interview)</option>
            <option value="Selected">Selected</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <div className="text-[12.5px] text-[#64748B]">
          Sorted by Match % &amp; CGPA &middot;{" "}
          <strong className="font-mono-data text-[#111827]">{filtered.length}</strong> record(s)
        </div>
      </div>

      {/* Table */}
      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">Loading applications...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">No applications match your filters.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                  <th className="px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Candidate</th>
                  <th className="px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Company / Drive</th>
                  <th className="px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Match %</th>
                  <th className="px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Resume / Missing</th>
                  <th className="px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">Stage</th>
                  <th className="px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {filtered.map((app) => (
                  <tr key={app.App_ID} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111827]">{app.Student_Name}</div>
                      <div className="font-mono-data text-[11.5px] text-[#64748B]">
                        {app.USN} &middot; {app.Branch} &middot; CGPA {app.CGPA != null ? Number(app.CGPA).toFixed(2) : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111827]">{app.Company_Name}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[12px] text-[#475569]">{app.Role}</span>
                        <span className={`badge-base text-[10px] ${tierBadge(app.Placement_Tier)}`}>
                          {app.Placement_Tier}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-data font-semibold text-[#1B365D]">
                      {app.Resume_Match_Score != null
                        ? `${Math.round(Number(app.Resume_Match_Score))}%`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 max-w-[240px]">
                      {app.Resume_ID ? (
                        <button
                          type="button"
                          onClick={() =>
                            api
                              .downloadVaultResume(
                                app.Student_ID,
                                app.Resume_ID,
                                `${app.Resume_Label || "resume"}.pdf`
                              )
                              .catch((err) => setBanner({ type: "error", message: err.message }))
                          }
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1B365D] hover:underline"
                        >
                          <Download className="w-3 h-3" strokeWidth={1.75} />
                          {app.Resume_Label || `Resume #${app.Resume_ID}`}
                        </button>
                      ) : (
                        <span className="text-[12px] text-[#64748B]">No vault PDF</span>
                      )}
                      {app.Missing_Skills && (
                        <div className="text-[11px] text-[#92400E] mt-0.5 truncate" title={app.Missing_Skills}>
                          Missing: {app.Missing_Skills}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`badge-base ${statusBadge(app.Status)}`}>
                        {app.Status === "Interview" ? "Shortlisted" : app.Status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={updatingId === app.App_ID || app.Status === "Interview"}
                          onClick={() => handleStageChange(app.App_ID, "Interview")}
                          className="inst-btn-secondary py-1 px-2 text-[11.5px] disabled:opacity-40"
                        >
                          Shortlist
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === app.App_ID || app.Status === "Selected"}
                          onClick={() => handleStageChange(app.App_ID, "Selected")}
                          className="inst-btn-primary py-1 px-2 text-[11.5px] disabled:opacity-40"
                        >
                          Select
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === app.App_ID || app.Status === "Rejected"}
                          onClick={() => handleStageChange(app.App_ID, "Rejected")}
                          className="inst-btn-danger py-1 px-2 text-[11.5px] disabled:opacity-40"
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Layout>
  );
}
