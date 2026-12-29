import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileDown,
  GraduationCap,
  Hash,
  Search,
  Target,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api, { getStoredUser } from "../../api";
import { useToast } from "../../context/ToastContext";
import { formatTierLabel, isPremierTier } from "../../constants/branches";

function getInitials(name) {
  if (!name) return "ST";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function formatMissingSkills(raw) {
  if (!raw) return "";
  const parts = String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 2) return parts.join(", ");
  return `${parts.slice(0, 2).join(", ")} +${parts.length - 2}`;
}

function TierPill({ tier }) {
  const label = formatTierLabel(tier || "TIER_3", true);
  if (isPremierTier(tier)) {
    return (
      <span
        title={formatTierLabel(tier)}
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13.5px] font-medium border bg-[var(--super-dream-bg)] border-[var(--super-dream-border)] text-[var(--super-dream-text)] whitespace-nowrap"
      >
        {label}
      </span>
    );
  }
  return (
    <span
      title={formatTierLabel(tier || "TIER_3")}
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13.5px] font-medium border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-secondary)] whitespace-nowrap"
    >
      {label}
    </span>
  );
}

function StageDotPill({ status }) {
  const label = status === "Interview" ? "Shortlisted" : status;
  let dotColor = "var(--text-muted)";
  if (status === "Selected") dotColor = "var(--dot-sage)";
  else if (status === "Interview") dotColor = "var(--dot-ochre)";
  else if (status === "Rejected") dotColor = "var(--dot-rose)";

  return (
    <span className="status-pill text-[13.5px]">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      <span>{label}</span>
    </span>
  );
}

export default function VerifyApplications() {
  const toast = useToast();
  const { data: currentUser } = getStoredUser();
  const isSuperAdmin =
    String((currentUser && currentUser.Admin_Role) || "").toUpperCase() === "SUPER_ADMIN";
  const [applications, setApplications] = useState([]);
  const [drives, setDrives] = useState([]);
  const [driveFilter, setDriveFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL"); // ALL | Applied | Interview | Selected | Rejected
  const [sortBy, setSortBy] = useState("match_cgpa"); // match_cgpa | cgpa_desc | newest
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [banner, setBanner] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { appId, status, override, title, ctaLabel, danger, placeholder }
  const [actionRemarks, setActionRemarks] = useState("");

  const loadAll = async (force = false) => {
    setLoading(true);
    const opts = force ? { force: true } : {};
    try {
      const [appRes, drRes] = await Promise.all([api.getApplications(opts), api.getInternships(opts)]);
      setApplications(appRes.data || []);
      setDrives(drRes.data || []);
    } catch (err) {
      if (err.status === 409) {
        const whenStr = err.reviewedAt
          ? ` on ${new Date(err.reviewedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`
          : "";
        setBanner({
          type: "error",
          message: `Decision already recorded${err.currentStatus ? ` (${err.currentStatus})` : ""}${err.reviewedBy ? ` by ${err.reviewedBy}` : ""}${whenStr}. Queue refreshed.`,
        });
        await loadAll();
      } else {
        setBanner({ type: "error", message: err.message });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const stageCounts = useMemo(() => {
    const counts = { total: applications.length, Applied: 0, Interview: 0, Selected: 0, Rejected: 0 };
    for (const a of applications) {
      if (counts[a.Status] !== undefined) counts[a.Status] += 1;
    }
    return counts;
  }, [applications]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications
      .filter((a) => {
        if (driveFilter && String(a.Internship_ID) !== String(driveFilter)) return false;
        if (stageFilter !== "ALL" && a.Status !== stageFilter) return false;
        if (q) {
          const hay = `${a.Student_Name || ""} ${a.USN || ""} ${a.Company_Name || ""} ${a.Role || ""} ${a.Branch || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "cgpa_desc") {
          const cg = Number(b.CGPA || 0) - Number(a.CGPA || 0);
          if (cg !== 0) return cg;
          return Number(b.Resume_Match_Score || 0) - Number(a.Resume_Match_Score || 0);
        }
        if (sortBy === "newest") {
          return Number(b.App_ID || 0) - Number(a.App_ID || 0);
        }
        const diff = Number(b.Resume_Match_Score || 0) - Number(a.Resume_Match_Score || 0);
        if (diff !== 0) return diff;
        return Number(b.CGPA || 0) - Number(a.CGPA || 0);
      });
  }, [applications, driveFilter, stageFilter, sortBy, searchQuery]);

  const handleStageChange = async (appId, newStatus, remarks = "", override = false) => {
    setUpdatingId(appId);
    setBanner(null);
    try {
      const payload = {
        app_id: appId,
        status: newStatus,
        remarks: remarks || undefined,
      };
      if (override) payload.override = true;
      await api.updateApplicationStatus(payload);
      setActionModal((prev) => (prev && prev.appId === appId ? null : prev));
      setActionRemarks("");
      const label = newStatus === "Interview" ? "Shortlisted" : newStatus;
      setBanner({
        type: "success",
        message: override
          ? `Override applied: application moved to '${label}'.`
          : `Application status updated to '${label}'.`,
      });
      toast.success(override ? `Override applied (${label}).` : `Application updated to ${label}.`);
      await loadAll(true);
    } catch (err) {
      if (err.status === 409) {
        const whenStr = err.reviewedAt
          ? ` on ${new Date(err.reviewedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`
          : "";
        setActionModal((prev) => (prev && prev.appId === appId ? null : prev));
        setActionRemarks("");
        const msg = `Decision already recorded${err.currentStatus ? ` (${err.currentStatus})` : ""}${err.reviewedBy ? ` by ${err.reviewedBy}` : ""}${whenStr}. Queue refreshed.`;
        setBanner({ type: "error", message: msg });
        toast.warning(msg);
        await loadAll(true);
      } else {
        setBanner({ type: "error", message: err.message });
        toast.error(err.message || "Failed to update application status.");
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const kpiCards = [
    {
      id: "ALL",
      label: "Total Applications",
      icon: ClipboardList,
      count: loading ? "-" : stageCounts.total,
    },
    {
      id: "Applied",
      label: "Applied",
      icon: Clock,
      count: loading ? "-" : stageCounts.Applied,
    },
    {
      id: "Interview",
      label: "Shortlisted",
      icon: UserCheck,
      count: loading ? "-" : stageCounts.Interview,
    },
    {
      id: "Selected",
      label: "Selected",
      icon: Award,
      count: loading ? "-" : stageCounts.Selected,
    },
  ];

  const stageTabs = [
    { id: "ALL", label: "All" },
    { id: "Applied", label: "Applied" },
    { id: "Interview", label: "Shortlisted" },
    { id: "Selected", label: "Selected" },
    { id: "Rejected", label: "Rejected" },
  ];

  return (
    <Layout
      title="Application Review"
      requiredRole="admin"
      headerActions={
        <span className="inline-flex items-center font-mono-data text-[14px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-4 py-2 whitespace-nowrap">
          {filtered.length} {filtered.length === 1 ? "Application" : "Applications"}
        </span>
      }
    >
      {/* Calm Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 text-[14.5px] text-[var(--text-primary)] flex items-center justify-between gap-3 ${
            banner.type === "error"
              ? "border-l-[var(--dot-rose)]"
              : "border-l-[var(--dot-sage)]"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {banner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--dot-sage)]" strokeWidth={1.75} />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Compact 4-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const active = stageFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setStageFilter(card.id)}
              className={`bg-[var(--bg-surface)] border rounded-[20px] p-5 text-left transition-colors ${
                active
                  ? "border-[var(--border-strong)]"
                  : "border-[var(--border-default)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
                <Icon className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                <span className="truncate">{card.label}</span>
              </div>
              <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
                {card.count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Unified Filter, Sort & Search Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-2.5 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)]">
          {stageTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-[14px] font-medium transition-colors whitespace-nowrap ${
                stageFilter === tab.id
                  ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by drive"
          value={driveFilter}
          onChange={(e) => setDriveFilter(e.target.value)}
          className="inst-input w-auto max-w-[260px] py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="">All Drives</option>
          {drives.map((d) => (
            <option key={d.Internship_ID} value={d.Internship_ID}>
              {d.Company_Name} - {d.Role}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort applications"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="match_cgpa">Match % &amp; CGPA</option>
          <option value="cgpa_desc">CGPA: High → Low</option>
          <option value="newest">Newest</option>
        </select>

        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student, USN, company, role..."
            className="inst-input py-2 pl-10 pr-3.5 text-[14.5px] rounded-xl"
          />
        </div>
      </div>

      {/* Application Review Cards (Contained Desktop Scroll) */}
      <div className="lg:max-h-[62vh] lg:overflow-y-auto overscroll-y-contain pr-2 space-y-3">
        {loading ? (
          <CardSkeleton count={4} />
        ) : filtered.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center text-[14.5px] text-[var(--text-muted)]">
            No applications match your filters.
          </div>
        ) : (
          filtered.map((app) => {
            const matchScore =
              app.Resume_Match_Score != null
                ? Math.max(0, Math.min(100, Math.round(Number(app.Resume_Match_Score))))
                : null;
            const isBusy = updatingId === app.App_ID;
            const canSelect = app.Status === "Applied" || app.Status === "Interview";
            const shortlistDisabled =
              isBusy || app.Status === "Interview" || app.Status === "Selected";
            const selectDisabled = isBusy || !canSelect;
            const rejectDisabled = isBusy || app.Status === "Rejected";

            return (
              <article
                key={app.App_ID}
                className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-colors"
              >
                {/* Left: Candidate & Drive Info */}
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[16px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                    {getInitials(app.Student_Name)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-serif-display text-[21px] font-medium leading-[1.25] text-[var(--text-primary)]">
                        {app.Student_Name}
                      </h3>
                      <StageDotPill status={app.Status} />
                      <TierPill tier={app.Placement_Tier} />
                    </div>

                    <div className="mt-1 text-[14.5px] text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">
                        {app.Company_Name}
                      </span>
                      <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                      <span>{app.Role}</span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Hash className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data">{app.USN}</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span>{app.Branch}</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <GraduationCap className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data font-medium text-[var(--text-primary)]">
                          {app.CGPA != null ? Number(app.CGPA).toFixed(2) : "-"}
                        </span>
                        <span className="text-[var(--text-muted)]">CGPA</span>
                      </span>

                      {matchScore !== null && (
                        <span className="inline-flex items-center gap-2">
                          <Target className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                          <span className="font-mono-data font-medium text-[var(--text-primary)]">
                            {matchScore}%
                          </span>
                          <span className="w-10 h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden shrink-0">
                            <span
                              className="block h-full rounded-full"
                              style={{
                                width: `${matchScore}%`,
                                backgroundColor:
                                  matchScore >= 70 ? "var(--dot-sage)" : "var(--brand-terracotta)",
                              }}
                            />
                          </span>
                        </span>
                      )}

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
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] transition-colors"
                        >
                          <FileDown className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
                          <span className="truncate max-w-[180px]" title={app.Resume_Label || "Uploaded Resume"}>
                            {app.Resume_Label || "Uploaded Resume"}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[13.5px] text-[var(--text-muted)]">No resume PDF</span>
                      )}

                      {app.Missing_Skills && (
                        <span
                          className="text-[13.5px] text-[var(--text-muted)] truncate max-w-[220px]"
                          title={`Missing: ${app.Missing_Skills}`}
                        >
                          Missing: {formatMissingSkills(app.Missing_Skills)}
                        </span>
                      )}
                    </div>

                    {(app.Notes || app.Reviewed_By_Name || app.Reviewed_At) &&
                      (app.Status === "Rejected" || app.Notes) && (
                        <div
                          className={`mt-2.5 text-[13.5px] text-[var(--text-secondary)] space-y-1 ${
                            app.Status === "Rejected"
                              ? "border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 px-3 py-2 rounded-r-lg"
                              : ""
                          }`}
                        >
                          {app.Status === "Rejected" && (app.Reviewed_By_Name || app.Reviewed_At) && (
                            <div className="text-[12.5px] text-[var(--text-muted)] font-mono-data">
                              {app.Reviewed_By_Name ? `Reviewed by ${app.Reviewed_By_Name}` : "Reviewed"}
                              {app.Reviewed_At
                                ? ` · ${new Date(app.Reviewed_At).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}`
                                : ""}
                            </div>
                          )}
                          {app.Notes && <div>{app.Notes}</div>}
                        </div>
                      )}
                  </div>
                </div>

                {/* Right: Restrained Stage Transition Controls */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={shortlistDisabled}
                    onClick={() => handleStageChange(app.App_ID, "Interview")}
                    className="px-3.5 py-2 rounded-xl text-[14px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-primary)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[var(--border-default)]"
                  >
                    Shortlist
                  </button>

                  {canSelect ? (
                    <button
                      type="button"
                      disabled={selectDisabled}
                      onClick={() => handleStageChange(app.App_ID, "Selected")}
                      className="px-4 py-2 rounded-xl text-[14px] font-medium bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Select
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="px-4 py-2 rounded-xl text-[14px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)] opacity-45 cursor-not-allowed"
                    >
                      Select
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={rejectDisabled}
                    onClick={() => {
                      setActionRemarks("");
                      setActionModal({
                        appId: app.App_ID,
                        status: "Rejected",
                        override: false,
                        title: `Reject Application - ${app.Student_Name} (${app.Company_Name})`,
                        ctaLabel: "Confirm Rejection",
                        danger: true,
                        placeholder: "Provide a reason visible to the candidate...",
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl text-[14px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-[var(--text-muted)] disabled:hover:border-[var(--border-default)]"
                  >
                    Reject
                  </button>

                  {isSuperAdmin && app.Status === "Rejected" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setActionRemarks("");
                        setActionModal({
                          appId: app.App_ID,
                          status: "Selected",
                          override: true,
                          title: `Re-approve / Select (Override) - ${app.Student_Name} (${app.Company_Name})`,
                          ctaLabel: "Confirm Override",
                          danger: false,
                          placeholder: "Provide mandatory remarks explaining this override...",
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl text-[14px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--dot-sage)]/60 hover:text-[var(--verified-text)] transition-colors disabled:opacity-40"
                    >
                      Re-select (Override)
                    </button>
                  )}

                  {isSuperAdmin && app.Status === "Selected" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setActionRemarks("");
                        setActionModal({
                          appId: app.App_ID,
                          status: "Rejected",
                          override: true,
                          title: `Revert / Reject (Override) - ${app.Student_Name} (${app.Company_Name})`,
                          ctaLabel: "Confirm Revert",
                          danger: true,
                          placeholder: "Provide mandatory remarks explaining why selection is reverted...",
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl text-[14px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-40"
                    >
                      Revert / Reject (Override)
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Reject / Override Application Remarks Modal */}
      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={actionModal ? actionModal.title : "Update Application"}
        maxWidth="max-w-[440px]"
        busy={Boolean(updatingId)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!actionRemarks.trim() || !actionModal) return;
            handleStageChange(
              actionModal.appId,
              actionModal.status,
              actionRemarks.trim(),
              Boolean(actionModal.override)
            );
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
              {actionModal && actionModal.override ? "Override Remarks (Required)" : "Rejection Remarks"}
            </label>
            <textarea
              rows={3}
              required
              value={actionRemarks}
              onChange={(e) => setActionRemarks(e.target.value)}
              placeholder={actionModal ? actionModal.placeholder : "Provide remarks..."}
              className="inst-input bg-[var(--bg-elevated)] resize-y"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--border-default)]">
            <button
              type="button"
              disabled={Boolean(updatingId)}
              onClick={() => setActionModal(null)}
              className="inst-btn-secondary px-5 py-2 text-[14.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(updatingId)}
              className={
                actionModal && !actionModal.danger
                  ? "inst-btn-primary px-5 py-2 text-[14.5px]"
                  : "inst-btn-danger rounded-full px-5 py-2 text-[14.5px]"
              }
            >
              {updatingId ? "Submitting..." : actionModal ? actionModal.ctaLabel : "Confirm"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
