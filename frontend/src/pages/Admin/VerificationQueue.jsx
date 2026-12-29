import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  FileDown,
  FileText,
  GraduationCap,
  Layers,
  MessageSquare,
  Search,
  ShieldAlert,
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

function getInitial(name) {
  if (!name) return "?";
  return String(name).trim().charAt(0).toUpperCase();
}

function formatDisplayDate(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatOfferComp(o) {
  if (o.Package_LPA != null && o.Package_LPA !== "") {
    return `₹${Number(o.Package_LPA).toFixed(2)} LPA`;
  }
  if (o.Stipend_Monthly != null && o.Stipend_Monthly !== "") {
    return `₹${Number(o.Stipend_Monthly).toLocaleString("en-IN")}/mo`;
  }
  return "-";
}

function TierPill({ tier }) {
  const label = formatTierLabel(tier || "TIER_3", true);
  if (isPremierTier(tier)) {
    return (
      <span
        title={formatTierLabel(tier)}
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--super-dream-bg)] border-[var(--super-dream-border)] text-[var(--super-dream-text)] whitespace-nowrap"
      >
        {label}
      </span>
    );
  }
  return (
    <span
      title={formatTierLabel(tier || "TIER_3")}
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-secondary)] whitespace-nowrap"
    >
      {label}
    </span>
  );
}

function StatusDotPill({ status }) {
  let dotColor = "var(--dot-ochre)";
  if (status === "Approved" || status === "Verified") dotColor = "var(--dot-sage)";
  else if (status === "Rejected" || status === "Outdated") dotColor = "var(--dot-rose)";
  return (
    <span className="status-pill text-[12.5px]">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      <span>{status}</span>
    </span>
  );
}

export default function VerificationQueue() {
  const toast = useToast();
  const { data: currentUser } = getStoredUser();
  const isSuperAdmin =
    String((currentUser && currentUser.Admin_Role) || "").toUpperCase() === "SUPER_ADMIN";
  const [tab, setTab] = useState("academics"); // academics | resumes | offers
  const [statusFilter, setStatusFilter] = useState("Pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedSkills, setExpandedSkills] = useState({});

  const [academics, setAcademics] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [offers, setOffers] = useState([]);
  const [pendingCounts, setPendingCounts] = useState({ academics: 0, resumes: 0, offers: 0 });
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  // Reject / Override remarks modal
  const [decisionModal, setDecisionModal] = useState(null); // { type, id, decision, override, title, ctaLabel, danger, placeholder, label }
  const [decisionRemarks, setDecisionRemarks] = useState("");
  const [processing, setProcessing] = useState(false);

  const loadAllQueues = useCallback(async (activeStatus = statusFilter, force = false) => {
    setLoading(true);
    const opts = force ? { force: true } : {};
    try {
      const [acadRes, resRes, offRes] = await Promise.all([
        api.adminListAcademicVerifications(activeStatus, opts),
        api.adminListResumes(activeStatus === "Approved" ? "Verified" : activeStatus, opts),
        api.getOffers(activeStatus, opts),
      ]);
      const acads = acadRes.data || [];
      const ress = resRes.data || [];
      const offs = offRes.data || [];
      setAcademics(acads);
      setResumes(ress);
      setOffers(offs);

      if (activeStatus === "Pending") {
        setPendingCounts({
          academics: acads.length,
          resumes: ress.length,
          offers: offs.length,
        });
      } else {
        // Refresh pending counts separately so a background count failure never hides loaded queues
        Promise.allSettled([
          api.adminListAcademicVerifications("Pending", opts),
          api.adminListResumes("Pending", opts),
          api.getOffers("Pending", opts),
        ]).then(([pAcad, pRes, pOff]) => {
          setPendingCounts((prev) => ({
            academics:
              pAcad.status === "fulfilled" ? (pAcad.value.data || []).length : prev.academics,
            resumes:
              pRes.status === "fulfilled" ? (pRes.value.data || []).length : prev.resumes,
            offers:
              pOff.status === "fulfilled" ? (pOff.value.data || []).length : prev.offers,
          }));
        });
      }
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load verification queue." });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadAllQueues(statusFilter);
  }, [loadAllQueues, statusFilter]);

  const openRejectModal = (type, id, label) => {
    setDecisionRemarks("");
    setDecisionModal({
      type,
      id,
      decision: "Rejected",
      override: false,
      title: `Reject Submission - ${label}`,
      ctaLabel: "Confirm Rejection",
      danger: true,
      placeholder: "Provide a specific reason visible to the student...",
      label,
    });
  };

  const openOverrideModal = (type, id, decision, label) => {
    setDecisionRemarks("");
    const isReapprove = decision === "Approved" || decision === "Verified";
    setDecisionModal({
      type,
      id,
      decision,
      override: true,
      title: isReapprove
        ? `Re-approve (Override) - ${label}`
        : `Revert / Reject (Override) - ${label}`,
      ctaLabel: isReapprove ? "Confirm Re-approval" : "Confirm Revert",
      danger: !isReapprove,
      placeholder: isReapprove
        ? "Provide mandatory remarks explaining the override approval..."
        : "Provide mandatory remarks explaining why this decision is reverted...",
      label,
    });
  };

  const handleDecision = async (type, id, decision, remarks = "", override = false) => {
    setProcessing(true);
    setBanner(null);
    try {
      const payload = override ? { status: decision, remarks, override: true } : { status: decision, remarks };
      if (type === "academics") {
        await api.adminReviewAcademicVerification(id, payload);
      } else if (type === "resumes") {
        await api.adminReviewResume(id, payload);
      } else {
        await api.adminReviewOffer(id, payload);
      }
      setDecisionModal(null);
      setDecisionRemarks("");
      const msg = override
        ? `Override applied: submission updated to ${decision}. Student notification and audit log recorded.`
        : `Submission marked as ${decision}. Student notification and audit event dispatched.`;
      setBanner({ type: "success", message: msg });
      toast.success(override ? `Override applied (${decision}).` : `Submission marked as ${decision}.`);
      await loadAllQueues(statusFilter, true);
    } catch (err) {
      if (err.status === 409) {
        const whenStr = err.reviewedAt
          ? ` on ${new Date(err.reviewedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`
          : "";
        setDecisionModal(null);
        setDecisionRemarks("");
        const msg = `Decision already recorded${err.currentStatus ? ` (${err.currentStatus})` : ""}${err.reviewedBy ? ` by ${err.reviewedBy}` : ""}${whenStr}. Queue refreshed.`;
        setBanner({ type: "error", message: msg });
        toast.warning(msg);
        await loadAllQueues(statusFilter, true);
      } else {
        setBanner({ type: "error", message: err.message });
        toast.error(err.message || "Failed to record decision.");
      }
    } finally {
      setProcessing(false);
    }
  };

  const totalPending =
    pendingCounts.academics + pendingCounts.resumes + pendingCounts.offers;

  const q = searchQuery.trim().toLowerCase();

  const filteredAcademics = useMemo(() => {
    if (!q) return academics;
    return academics.filter((r) =>
      `${r.Student_Name || ""} ${r.USN || ""} ${r.Branch || ""} ${r.Status || ""} ${r.Admin_Remarks || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [academics, q]);

  const filteredResumes = useMemo(() => {
    if (!q) return resumes;
    return resumes.filter((r) => {
      const skillsText = Array.isArray(r.Parsed_Skills) ? r.Parsed_Skills.join(" ") : "";
      return `${r.Label || ""} ${r.Student_Name || ""} ${r.USN || ""} ${r.Branch || ""} ${skillsText} ${r.Admin_Remarks || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [resumes, q]);

  const filteredOffers = useMemo(() => {
    if (!q) return offers;
    return offers.filter((o) =>
      `${o.Company_Name || ""} ${o.Role || ""} ${o.Student_Name || ""} ${o.USN || ""} ${o.Branch || ""} ${o.Placement_Tier || ""} ${o.Admin_Remarks || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [offers, q]);

  const kpiCards = [
    {
      id: "total",
      label: "Total Pending",
      icon: ShieldAlert,
      count: loading && totalPending === 0 ? "-" : totalPending,
      active: statusFilter === "Pending",
      onClick: () => setStatusFilter("Pending"),
    },
    {
      id: "academics",
      label: "Academics",
      icon: GraduationCap,
      count: loading && totalPending === 0 ? "-" : pendingCounts.academics,
      active: tab === "academics",
      onClick: () => setTab("academics"),
    },
    {
      id: "resumes",
      label: "Resumes",
      icon: FileText,
      count: loading && totalPending === 0 ? "-" : pendingCounts.resumes,
      active: tab === "resumes",
      onClick: () => setTab("resumes"),
    },
    {
      id: "offers",
      label: "Direct Offers",
      icon: Award,
      count: loading && totalPending === 0 ? "-" : pendingCounts.offers,
      active: tab === "offers",
      onClick: () => setTab("offers"),
    },
  ];

  const queueTabs = [
    { id: "academics", label: "Academics", count: academics.length },
    { id: "resumes", label: "Resumes", count: resumes.length },
    { id: "offers", label: "Direct Offers", count: offers.length },
  ];

  const emptyMessage =
    statusFilter === "Pending" && !q
      ? "No pending items in this queue"
      : "No items match your filters";

  return (
    <Layout
      title="Verification Queue"
      requiredRole="admin"
      headerActions={
        <span className="inline-flex items-center font-mono-data text-[13.5px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-4 py-2 whitespace-nowrap">
          {totalPending} Pending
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
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={`bg-[var(--bg-surface)] border rounded-[20px] p-5 text-left transition-colors ${
                card.active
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

      {/* Row 1: Queue Segmented Pill Bar */}
      <div className="overflow-x-auto pb-0.5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full p-1.5 inline-flex items-center gap-1">
          {queueTabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-[15px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`font-mono-data text-[12.5px] px-2 py-0.5 rounded-full ${
                    active
                      ? "bg-[var(--brand-primary-fg)]/15 text-[var(--brand-primary-fg)]"
                      : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Filter & Search Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-2.5 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)]">
          {["Pending", "Approved", "Rejected", "All"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {st === "Approved" && tab === "resumes" ? "Verified" : st}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student, USN, branch, company, skill..."
            className="inst-input py-2 pl-10 pr-3.5 text-[14px] rounded-xl"
          />
        </div>
      </div>

      {/* Contained Scroll Card Lists */}
      <div className="lg:max-h-[60vh] lg:overflow-y-auto overscroll-y-contain pr-2 space-y-3">
        {loading ? (
          <CardSkeleton count={4} />
        ) : tab === "academics" ? (
          filteredAcademics.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center text-[14.5px] text-[var(--text-muted)]">
              {emptyMessage}
            </div>
          ) : (
            filteredAcademics.map((r) => (
              <article
                key={r.Request_ID}
                className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] px-6 py-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[16px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                    {getInitials(r.Student_Name)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
                        {r.Student_Name}
                      </h3>
                      <StatusDotPill status={r.Status} />
                    </div>

                    <div className="mt-0.5 text-[13.5px] text-[var(--text-muted)] font-mono-data">
                      {r.USN} · {r.Branch}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[14px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data">
                          <span className="text-[var(--text-muted)]">
                            {Number(r.Current_CGPA).toFixed(2)} →
                          </span>{" "}
                          <span className="font-medium text-[var(--text-primary)]">
                            {Number(r.Proposed_CGPA).toFixed(2)}
                          </span>
                        </span>
                        <span className="text-[var(--text-muted)]">CGPA</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data">
                          <span className="text-[var(--text-muted)]">
                            {r.Current_Backlogs} →
                          </span>{" "}
                          <span className="font-medium text-[var(--text-primary)]">
                            {r.Proposed_Backlogs}
                          </span>
                        </span>
                        <span className="text-[var(--text-muted)]">Backlogs</span>
                      </span>

                      {r.Created_At && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                          <span className="font-mono-data text-[13.5px]">
                            {formatDisplayDate(r.Created_At)}
                          </span>
                        </span>
                      )}
                    </div>

                    {(r.Admin_Remarks || r.Reviewed_By_Name || r.Reviewed_At) && (
                      <div
                        className={`mt-2.5 text-[13px] text-[var(--text-secondary)] space-y-1 ${
                          r.Status === "Rejected"
                            ? "border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 px-3 py-2 rounded-r-lg"
                            : "inline-flex items-start gap-1.5"
                        }`}
                      >
                        {r.Status === "Rejected" && (r.Reviewed_By_Name || r.Reviewed_At) && (
                          <div className="text-[12px] text-[var(--text-muted)] font-mono-data">
                            {r.Reviewed_By_Name ? `Reviewed by ${r.Reviewed_By_Name}` : "Reviewed"}
                            {r.Reviewed_At ? ` · ${formatDisplayDate(r.Reviewed_At)}` : ""}
                          </div>
                        )}
                        {r.Admin_Remarks && (
                          <div className="flex items-start gap-1.5">
                            {r.Status !== "Rejected" && (
                              <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" strokeWidth={1.75} />
                            )}
                            <span>{r.Admin_Remarks}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .downloadAcademicProof(r.Request_ID, `proof_${r.Request_ID}.pdf`)
                        .catch((err) => setBanner({ type: "error", message: err.message }))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    Proof
                  </button>

                  {r.Status === "Pending" && (
                    <>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          handleDecision(
                            "academics",
                            r.Request_ID,
                            "Approved",
                            "Verified against marksheet PDF."
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] text-[13.5px] font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2} />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          openRejectModal("academics", r.Request_ID, `${r.Student_Name} (${r.USN})`)
                        }
                        className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {isSuperAdmin && r.Status === "Rejected" && (
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        openOverrideModal("academics", r.Request_ID, "Approved", `${r.Student_Name} (${r.USN})`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] hover:border-[var(--dot-sage)]/60 hover:text-[var(--verified-text)] transition-colors disabled:opacity-50"
                    >
                      Re-approve (Override)
                    </button>
                  )}
                  {isSuperAdmin && r.Status === "Approved" && (
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        openOverrideModal("academics", r.Request_ID, "Rejected", `${r.Student_Name} (${r.USN})`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-50"
                    >
                      Revert / Reject (Override)
                    </button>
                  )}
                </div>
              </article>
            ))
          )
        ) : tab === "resumes" ? (
          filteredResumes.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center text-[14.5px] text-[var(--text-muted)]">
              {emptyMessage}
            </div>
          ) : (
            filteredResumes.map((r) => {
              const allSkills = Array.isArray(r.Parsed_Skills) ? r.Parsed_Skills : [];
              const isExpanded = Boolean(expandedSkills[r.Resume_ID]);
              const visibleSkills = isExpanded ? allSkills : allSkills.slice(0, 8);
              const extraCount = allSkills.length - 8;

              return (
                <article
                  key={r.Resume_ID}
                  className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] px-6 py-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" strokeWidth={1.75} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
                          {r.Label}
                        </h3>
                        <StatusDotPill status={r.Verification_Status} />
                        {r.is_outdated && <StatusDotPill status="Outdated" />}
                      </div>

                      <div className="mt-0.5 text-[14px] text-[var(--text-secondary)]">
                        <span>{r.Student_Name}</span>
                        <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                        <span className="font-mono-data text-[13.5px] text-[var(--text-muted)]">
                          {r.USN} · {r.Branch}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {visibleSkills.length > 0 ? (
                          visibleSkills.map((skill, idx) => (
                            <span
                              key={`${skill}-${idx}`}
                              className="px-2.5 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13px] text-[var(--text-primary)]"
                            >
                              {skill}
                            </span>
                          ))
                        ) : (
                          <span className="text-[13px] text-[var(--text-muted)]">
                            No skills extracted
                          </span>
                        )}
                        {extraCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSkills((prev) => ({
                                ...prev,
                                [r.Resume_ID]: !prev[r.Resume_ID],
                              }))
                            }
                            className="px-2.5 py-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            {isExpanded ? "Show less" : `+${extraCount} more`}
                          </button>
                        )}
                      </div>

                      {(r.Admin_Remarks || r.Reviewed_By_Name || r.Verified_At) && (
                        <div
                          className={`mt-2.5 text-[13px] text-[var(--text-secondary)] space-y-1 ${
                            r.Verification_Status === "Rejected"
                              ? "border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 px-3 py-2 rounded-r-lg"
                              : "inline-flex items-start gap-1.5"
                          }`}
                        >
                          {r.Verification_Status === "Rejected" && (r.Reviewed_By_Name || r.Verified_At) && (
                            <div className="text-[12px] text-[var(--text-muted)] font-mono-data">
                              {r.Reviewed_By_Name ? `Reviewed by ${r.Reviewed_By_Name}` : "Reviewed"}
                              {r.Verified_At ? ` · ${formatDisplayDate(r.Verified_At)}` : ""}
                            </div>
                          )}
                          {r.Admin_Remarks && (
                            <div className="flex items-start gap-1.5">
                              {r.Verification_Status !== "Rejected" && (
                                <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" strokeWidth={1.75} />
                              )}
                              <span>{r.Admin_Remarks}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        api
                          .downloadVaultResume(r.Student_ID, r.Resume_ID, `${r.Label}.pdf`)
                          .catch((err) => setBanner({ type: "error", message: err.message }))
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] transition-colors"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                      PDF
                    </button>

                    {r.Verification_Status === "Pending" && (
                      <>
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() =>
                            handleDecision("resumes", r.Resume_ID, "Verified", "Verified by TPO.")
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] text-[13.5px] font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2} />
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() =>
                            openRejectModal("resumes", r.Resume_ID, `${r.Label} (${r.USN})`)
                          }
                          className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {isSuperAdmin && r.Verification_Status === "Rejected" && (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          openOverrideModal("resumes", r.Resume_ID, "Verified", `${r.Label} (${r.USN})`)
                        }
                        className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] hover:border-[var(--dot-sage)]/60 hover:text-[var(--verified-text)] transition-colors disabled:opacity-50"
                      >
                        Re-approve (Override)
                      </button>
                    )}
                    {isSuperAdmin && r.Verification_Status === "Verified" && (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          openOverrideModal("resumes", r.Resume_ID, "Rejected", `${r.Label} (${r.USN})`)
                        }
                        className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-50"
                      >
                        Revert / Reject (Override)
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )
        ) : filteredOffers.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center text-[14.5px] text-[var(--text-muted)]">
            {emptyMessage}
          </div>
        ) : (
          filteredOffers.map((o) => (
            <article
              key={o.Offer_ID}
              className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] px-6 py-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-colors"
            >
              <div className="flex items-start gap-4 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[18px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                  {getInitial(o.Company_Name)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
                      {o.Role}
                    </h3>
                    <TierPill tier={o.Placement_Tier} />
                    <StatusDotPill status={o.Status} />
                  </div>

                  <div className="mt-1 text-[14.5px] text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {o.Company_Name}
                    </span>
                    <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                    <span>{o.Student_Name}</span>
                    <span className="ml-1.5 font-mono-data text-[13px] text-[var(--text-muted)]">
                      ({o.USN} · {o.Branch})
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13.5px] text-[var(--text-secondary)]">
                    {o.Offer_Type && <span>{o.Offer_Type}</span>}
                    {o.Created_At && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data">{formatDisplayDate(o.Created_At)}</span>
                      </span>
                    )}
                  </div>

                  {(o.Admin_Remarks || o.Reviewed_By_Name || o.Reviewed_At) && (
                    <div
                      className={`mt-2.5 text-[13px] text-[var(--text-secondary)] space-y-1 ${
                        o.Status === "Rejected"
                          ? "border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 px-3 py-2 rounded-r-lg"
                          : "inline-flex items-start gap-1.5"
                      }`}
                    >
                      {o.Status === "Rejected" && (o.Reviewed_By_Name || o.Reviewed_At) && (
                        <div className="text-[12px] text-[var(--text-muted)] font-mono-data">
                          {o.Reviewed_By_Name ? `Reviewed by ${o.Reviewed_By_Name}` : "Reviewed"}
                          {o.Reviewed_At ? ` · ${formatDisplayDate(o.Reviewed_At)}` : ""}
                        </div>
                      )}
                      {o.Admin_Remarks && (
                        <div className="flex items-start gap-1.5">
                          {o.Status !== "Rejected" && (
                            <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" strokeWidth={1.75} />
                          )}
                          <span>{o.Admin_Remarks}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col xl:items-end justify-between gap-3 shrink-0">
                <div className="font-serif-display text-[22px] font-medium leading-none text-[var(--text-primary)] tabular-nums">
                  {formatOfferComp(o)}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .downloadOfferLetter(o.Offer_ID, `offer_${o.Offer_ID}.pdf`)
                        .catch((err) => setBanner({ type: "error", message: err.message }))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    Letter
                  </button>

                  {o.Status === "Pending" && (
                    <>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          handleDecision(
                            "offers",
                            o.Offer_ID,
                            "Approved",
                            "Verified against offer letter PDF."
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] text-[13.5px] font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2} />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          openRejectModal("offers", o.Offer_ID, `${o.Company_Name} (${o.USN})`)
                        }
                        className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {isSuperAdmin && o.Status === "Rejected" && (
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        openOverrideModal("offers", o.Offer_ID, "Approved", `${o.Company_Name} (${o.USN})`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] hover:border-[var(--dot-sage)]/60 hover:text-[var(--verified-text)] transition-colors disabled:opacity-50"
                    >
                      Re-approve (Override)
                    </button>
                  )}
                  {isSuperAdmin && o.Status === "Approved" && (
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        openOverrideModal("offers", o.Offer_ID, "Rejected", `${o.Company_Name} (${o.USN})`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/40 transition-colors disabled:opacity-50"
                    >
                      Revert / Reject (Override)
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Reject / Override Modal (mandatory remarks) */}
      <Modal
        open={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={decisionModal ? decisionModal.title : "Update Submission"}
        maxWidth="max-w-[440px]"
        busy={processing}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!decisionRemarks.trim() || !decisionModal) return;
            handleDecision(
              decisionModal.type,
              decisionModal.id,
              decisionModal.decision,
              decisionRemarks.trim(),
              Boolean(decisionModal.override)
            );
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13.5px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
              {decisionModal && decisionModal.override ? "Override Remarks (Required)" : "Rejection Reason"}
            </label>
            <textarea
              rows={3}
              required
              value={decisionRemarks}
              onChange={(e) => setDecisionRemarks(e.target.value)}
              placeholder={decisionModal ? decisionModal.placeholder : "Provide remarks..."}
              className="inst-input bg-[var(--bg-elevated)] resize-y"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--border-default)]">
            <button
              type="button"
              disabled={processing}
              onClick={() => setDecisionModal(null)}
              className="inst-btn-secondary px-5 py-2 text-[14px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={processing}
              className={
                decisionModal && !decisionModal.danger
                  ? "inst-btn-primary px-5 py-2 text-[14px]"
                  : "inst-btn-danger rounded-full px-5 py-2 text-[14px]"
              }
            >
              {processing ? "Submitting..." : decisionModal ? decisionModal.ctaLabel : "Confirm"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
