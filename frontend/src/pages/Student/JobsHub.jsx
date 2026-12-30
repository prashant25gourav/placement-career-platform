import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileDown,
  FileText,
  GraduationCap,
  Layers,
  Lock,
  Plus,
  Search,
  Sparkles,
  Target,
  Users,
  X,
  XCircle,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api, { getStoredUser } from "../../api";
import { useToast } from "../../context/ToastContext";
import {
  classifyPreviewTier as sharedClassifyTier,
  formatTierLabel,
} from "../../constants/branches";

function getMonogram(name) {
  return (name || "C")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function formatDisplayDate(val) {
  if (!val) return "-";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatComp(lpa, stipend) {
  if (lpa != null) return `₹${Number(lpa).toFixed(2)} LPA`;
  if (stipend != null) return `₹${Number(stipend).toLocaleString("en-IN")}/mo`;
  return null;
}

function offerStatusLabel(status) {
  if (status === "Approved") return "Verified";
  if (status === "Pending") return "Pending Review";
  return status || "Pending Review";
}

function StatusDotPill({ status, label }) {
  const isRejected = status === "Rejected";
  let dotColor = "var(--text-muted)";
  if (["Eligible", "Selected", "Approved", "Verified"].includes(status)) {
    dotColor = "var(--dot-sage)";
  } else if (["Pending", "Pending Review", "Interview", "Shortlisted"].includes(status)) {
    dotColor = "var(--dot-ochre)";
  } else if (["Ineligible", "Rejected", "Closed"].includes(status)) {
    dotColor = "var(--dot-rose)";
  }
  if (isRejected) {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[13.5px] font-medium border whitespace-nowrap"
        style={{
          backgroundColor: "var(--rejected-bg)",
          borderColor: "var(--rejected-border)",
          color: "var(--rejected-text)",
        }}
      >
        <span
          aria-hidden="true"
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: "var(--dot-rose)" }}
        />
        <span>{label || status}</span>
      </span>
    );
  }
  return (
    <span className="status-pill">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      <span>{label || status}</span>
    </span>
  );
}

function formatBranches(raw) {
  if (!raw || String(raw).toUpperCase() === "ALL") return "All";
  return String(raw)
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean)
    .join(", ");
}

function summarizeLockReason(reasons) {
  if (!Array.isArray(reasons) || reasons.length === 0) return "Locked";
  const first = String(reasons[0] || "").trim().replace(/\.$/, "");
  if (!first) return "Locked";
  return `Locked · ${first}`;
}

function normalizeSkillToken(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase();
}

function splitSkillList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(normalizeSkillToken).filter(Boolean);
  return String(raw)
    .split(/[,;\n]+/)
    .map(normalizeSkillToken)
    .filter(Boolean);
}

function parseDateMs(val) {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function getTodayIstDateString() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function isDriveDeadlinePassed(deadlineVal) {
  if (!deadlineVal) return false;
  const raw = String(deadlineVal).trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  let dlDateStr;
  if (isoMatch) {
    dlDateStr = isoMatch[1];
  } else {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return false;
    dlDateStr = parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  }
  return dlDateStr < getTodayIstDateString();
}

function isDriveClosed(drive) {
  return drive.Drive_Status === "Closed" || isDriveDeadlinePassed(drive.Deadline);
}

function computeDriveMatchScore(drive, studentSkillSet, cachedGaps) {
  const cached = cachedGaps && cachedGaps[drive.Internship_ID];
  if (cached && cached.match_score != null && !cached.error) {
    return Number(cached.match_score);
  }
  if (drive.skill_match_score != null) return Number(drive.skill_match_score);
  if (drive.match_percentage != null) return Number(drive.match_percentage);
  const req = splitSkillList(drive.Required_Skills);
  if (req.length === 0) return 0;
  let matched = 0;
  for (const r of req) {
    if (studentSkillSet.has(r)) matched += 1;
  }
  return Math.round((matched / req.length) * 100);
}

function tierBadgeClass(tier) {
  switch (tier) {
    case "TIER_1":
      return "tier-super-dream";
    case "TIER_2":
      return "tier-dream";
    case "TIER_3":
      return "tier-standard";
    default:
      return "tier-internship";
  }
}

function classifyPreviewTier(offerType, lpa) {
  return sharedClassifyTier(offerType, lpa);
}

function MatchRing({ score }) {
  const pct = Math.min(100, Math.max(0, Number(score || 0)));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return (
    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
      <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--border-default)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={pct >= 75 ? "var(--verified-text)" : "var(--brand-terracotta)"}
          strokeWidth="6"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="butt"
        />
      </svg>
      <span className="font-mono-data absolute text-[13.5px] font-semibold text-[var(--text-primary)]">
        {Math.round(pct)}%
      </span>
    </div>
  );
}

const PIPELINE_STAGES = ["Applied", "Interview", "Selected"];

export default function JobsHub() {
  const { data: student } = getStoredUser();
  const studentId = student && student.Student_ID;
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialParam = searchParams.get("tab");
  const initialTab =
    initialParam === "applications" || initialParam === "offers"
      ? initialParam
      : "opportunities";
  const initialElig = initialParam === "eligible" ? "eligible" : "all";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [eligFilter, setEligFilter] = useState(initialElig); // all | eligible | ineligible

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "applications" || t === "offers") {
      setActiveTab(t);
    } else if (t === "eligible") {
      setActiveTab("opportunities");
      setEligFilter("eligible");
    } else {
      setActiveTab("opportunities");
      setEligFilter("all");
    }
  }, [searchParams]);
  const [typeFilter, setTypeFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const [oppSort, setOppSort] = useState("date_asc"); // date_asc | date_desc | match_desc | match_asc
  const [appSort, setAppSort] = useState("date_desc"); // date_desc | date_asc | match_desc | match_asc
  const [search, setSearch] = useState("");

  const [drives, setDrives] = useState([]);
  const [applications, setApplications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedResumeByDrive, setSelectedResumeByDrive] = useState({});
  const [skillGaps, setSkillGaps] = useState({});
  const [expandedDriveId, setExpandedDriveId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState(null);
  const [banner, setBanner] = useState(null); // { type: "error" | "success", message }

  // Direct offer modal state
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offerForm, setOfferForm] = useState({
    company_name: "",
    role: "",
    offer_type: "Full-Time",
    package_lpa: "",
    stipend_monthly: "",
    offer_letter_pdf: null,
  });
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const loadAll = async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const [eligRes, appRes, offRes, resRes] = await Promise.all([
        api.getStudentEligibility(studentId),
        api.getStudentApplications(studentId),
        api.getOffers(),
        api.getStudentResumes(studentId),
      ]);
      setDrives(eligRes.data || []);
      setApplications(appRes.data || []);
      setOffers(offRes.data || []);
      setResumes(resRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load jobs data." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const verifiedResumes = useMemo(
    () => resumes.filter((r) => r.Verification_Status === "Verified"),
    [resumes]
  );

  const defaultVerifiedResumeId = useMemo(() => {
    const def = verifiedResumes.find((r) => r.Is_Default);
    return (def && def.Resume_ID) || (verifiedResumes[0] && verifiedResumes[0].Resume_ID) || "";
  }, [verifiedResumes]);

  const appliedDriveIds = useMemo(
    () => new Set(applications.map((a) => a.Internship_ID)),
    [applications]
  );

  const activeDrives = useMemo(
    () => drives.filter((d) => !isDriveClosed(d)),
    [drives]
  );
  const eligibleCount = useMemo(
    () => activeDrives.filter((d) => d.Is_Eligible === true).length,
    [activeDrives]
  );
  const nonEligibleCount = useMemo(
    () => drives.filter((d) => !d.Is_Eligible || isDriveClosed(d)).length,
    [drives]
  );
  const onCampusOffers = useMemo(
    () => applications.filter((a) => a.Status === "Selected"),
    [applications]
  );
  const totalApprovedOffers =
    onCampusOffers.length + offers.filter((o) => o.Status === "Approved").length;

  const studentSkillSet = useMemo(() => {
    const set = new Set();
    if (student) {
      for (const s of splitSkillList(student.Skills)) set.add(s);
      for (const s of splitSkillList(student.Parsed_Skills)) set.add(s);
    }
    for (const r of verifiedResumes) {
      for (const s of splitSkillList(r.Parsed_Skills)) set.add(s);
    }
    return set;
  }, [student, verifiedResumes]);

  const filteredDrives = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = drives.filter((d) => {
      const closed = isDriveClosed(d);
      if (eligFilter === "eligible" && (!d.Is_Eligible || closed)) return false;
      if (eligFilter === "ineligible" && (d.Is_Eligible && !closed)) return false;
      if (typeFilter !== "all" && d.Job_Type !== typeFilter) return false;
      if (tierFilter !== "all" && (d.Placement_Tier || "Internship") !== tierFilter) return false;
      if (
        q &&
        `${d.Company_Name} ${d.Role} ${d.Required_Skills || ""} ${d.Placement_Tier || ""} ${formatTierLabel(d.Placement_Tier || d.Job_Type)}`
          .toLowerCase()
          .indexOf(q) === -1
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const aClosed = isDriveClosed(a) ? 1 : 0;
      const bClosed = isDriveClosed(b) ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      if (oppSort === "date_asc" || oppSort === "date_desc") {
        const da = parseDateMs(a.Deadline);
        const db = parseDateMs(b.Deadline);
        if (da === null && db === null) return 0;
        if (da === null) return 1; // missing deadlines last
        if (db === null) return -1;
        return oppSort === "date_asc" ? da - db : db - da;
      }
      const ma = computeDriveMatchScore(a, studentSkillSet, skillGaps);
      const mb = computeDriveMatchScore(b, studentSkillSet, skillGaps);
      return oppSort === "match_desc" ? mb - ma : ma - mb;
    });
  }, [drives, eligFilter, typeFilter, tierFilter, search, oppSort, studentSkillSet, skillGaps]);

  const sortedApplications = useMemo(() => {
    return [...applications].sort((a, b) => {
      if (appSort === "date_desc" || appSort === "date_asc") {
        const da = parseDateMs(a.Apply_Date || a.applied_at);
        const db = parseDateMs(b.Apply_Date || b.applied_at);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return appSort === "date_desc" ? db - da : da - db;
      }
      const ma = Number(a.Resume_Match_Score ?? a.skill_match_score ?? 0);
      const mb = Number(b.Resume_Match_Score ?? b.skill_match_score ?? 0);
      return appSort === "match_desc" ? mb - ma : ma - mb;
    });
  }, [applications, appSort]);

  const toggleSkillGap = async (driveId) => {
    if (expandedDriveId === driveId) {
      setExpandedDriveId(null);
      return;
    }
    setExpandedDriveId(driveId);
    if (skillGaps[driveId]) return;
    try {
      const res = await api.getDriveSkillGap(driveId, studentId);
      setSkillGaps((prev) => ({ ...prev, [driveId]: res.data }));
    } catch (err) {
      setSkillGaps((prev) => ({ ...prev, [driveId]: { error: err.message } }));
    }
  };

  const handleApply = async (drive) => {
    setBanner(null);
    setApplyingId(drive.Internship_ID);
    const chosenResumeId =
      selectedResumeByDrive[drive.Internship_ID] !== undefined
        ? selectedResumeByDrive[drive.Internship_ID]
        : defaultVerifiedResumeId;

    try {
      const payload = {
        student_id: studentId,
        internship_id: drive.Internship_ID,
      };
      if (chosenResumeId) payload.resume_id = Number(chosenResumeId);
      const res = await api.applyInternship(payload);
      const match = res.data && res.data.match_score;
      const successMsg = `Application submitted for ${drive.Company_Name} - ${drive.Role}${
        match != null ? ` (Skill Match: ${match}%)` : ""
      }.`;
      setBanner({ type: "success", message: successMsg });
      toast.success(successMsg);
      await loadAll();
    } catch (err) {
      // Display exact 403 / 409 backend messages verbatim
      const errMsg = `HTTP ${err.status || "Error"}: ${err.message}`;
      setBanner({ type: "error", message: errMsg });
      toast.error(err.message || errMsg);
    } finally {
      setApplyingId(null);
    }
  };

  const handleOfferSubmit = async (e) => {
    e.preventDefault();
    if (!offerForm.offer_letter_pdf) {
      setBanner({ type: "error", message: "Please attach the offer letter PDF." });
      return;
    }
    setSubmittingOffer(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("company_name", offerForm.company_name);
      fd.append("role", offerForm.role);
      fd.append("offer_type", offerForm.offer_type);
      if (offerForm.offer_type === "Full-Time" && offerForm.package_lpa !== "") {
        fd.append("package_lpa", offerForm.package_lpa);
      }
      if (offerForm.offer_type === "Internship" && offerForm.stipend_monthly !== "") {
        fd.append("stipend_monthly", offerForm.stipend_monthly);
      }
      fd.append("offer_letter_pdf", offerForm.offer_letter_pdf);

      await api.submitDirectOffer(fd);
      setOfferModalOpen(false);
      setOfferForm({
        company_name: "",
        role: "",
        offer_type: "Full-Time",
        package_lpa: "",
        stipend_monthly: "",
        offer_letter_pdf: null,
      });
      setBanner({
        type: "success",
        message: "Direct offer submitted for TPO verification.",
      });
      toast.success("Direct offer submitted for TPO verification.");
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to submit direct offer.");
    } finally {
      setSubmittingOffer(false);
    }
  };

  const previewTier = classifyPreviewTier(offerForm.offer_type, offerForm.package_lpa);

  return (
    <Layout hideHeader requiredRole="student">
      <div className="space-y-6">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-serif-display text-[34px] sm:text-[36px] font-medium tracking-[-0.015em] leading-[1.15] text-[var(--text-primary)]">
            Jobs &amp; Offers
          </h1>
          {activeTab === "offers" && (
            <button
              type="button"
              onClick={() => setOfferModalOpen(true)}
              className="inst-btn-primary shrink-0"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              Report Direct Offer
            </button>
          )}
        </div>

        {/* Segmented Pill Tabs (+ Applications Sort on right) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="overflow-x-auto max-w-full">
            <div className="inline-flex items-center gap-1 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full p-1.5">
              {[
                { id: "opportunities", label: "Opportunities", count: activeDrives.length },
                { id: "applications", label: "Applications", count: applications.length },
                { id: "offers", label: "Offers", count: onCampusOffers.length + offers.length },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setSearchParams(tab.id === "opportunities" ? {} : { tab: tab.id });
                      setBanner(null);
                    }}
                    className={`inline-flex items-center gap-2 px-5 py-2 text-[15px] font-medium whitespace-nowrap rounded-full transition-colors ${
                      active
                        ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] shadow-sm"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono-data text-[13.5px] px-2 py-0.5 rounded-full ${
                        active
                          ? "bg-[var(--brand-primary-fg)]/15 text-[var(--brand-primary-fg)]"
                          : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {activeTab === "applications" && (
            <select
              aria-label="Sort applications"
              value={appSort}
              onChange={(e) => setAppSort(e.target.value)}
              className="inst-input w-auto bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl px-3.5 py-2 text-[14.5px] text-[var(--text-primary)]"
            >
              <option value="date_desc">Date: Newest</option>
              <option value="date_asc">Date: Oldest</option>
              <option value="match_desc">Skill Match: High → Low</option>
              <option value="match_asc">Skill Match: Low → High</option>
            </select>
          )}
        </div>

      {/* Calm Feedback Banner */}
      {banner && (
        <div
          className={`shrink-0 mb-5 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 text-[14.5px] text-[var(--text-primary)] flex items-center justify-between gap-3 ${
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
            aria-label="Dismiss message"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* TAB 1: OPPORTUNITIES */}
      {activeTab === "opportunities" && (
        <div>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-5">
            {[
              {
                label: "Total Active",
                value: activeDrives.length,
                icon: Briefcase,
                onClick: () => setEligFilter("all"),
              },
              {
                label: "Eligible",
                value: eligibleCount,
                icon: Sparkles,
                onClick: () => setEligFilter("eligible"),
              },
              {
                label: "Non-Eligible",
                value: nonEligibleCount,
                icon: XCircle,
                onClick: () => setEligFilter("ineligible"),
              },
              {
                label: "Applications",
                value: applications.length,
                icon: ClipboardCheck,
                onClick: () => {
                  setActiveTab("applications");
                  setSearchParams({ tab: "applications" });
                },
              },
              {
                label: "Approved Offers",
                value: totalApprovedOffers,
                icon: Award,
                onClick: () => {
                  setActiveTab("offers");
                  setSearchParams({ tab: "offers" });
                },
              },
            ].map((k, idx) => {
              const Icon = k.icon;
              return (
                <button
                  key={k.label}
                  type="button"
                  onClick={k.onClick}
                  className={`bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-5 text-left transition-colors ${
                    idx === 4 ? "col-span-2 sm:col-span-1" : ""
                  }`}
                >
                  <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
                    <Icon className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{k.label}</span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                      {k.value}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {verifiedResumes.length === 0 && (
            <div className="shrink-0 mb-5 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 border-l-[var(--dot-ochre)] text-[var(--text-primary)] text-[14.5px] flex flex-wrap items-center justify-between gap-2">
              <span>
                Upload and verify a resume before applying.
              </span>
              <Link to="/student/resumes" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium underline whitespace-nowrap">
                Open Resume Vault
              </Link>
            </div>
          )}

          {/* Fixed Filter / Sort / Search Bar */}
          <div className="shrink-0 bento-card p-4 mb-5 flex flex-wrap items-center gap-3">
            <div className="inline-flex p-1 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-full">
              {[
                { id: "all", label: "All" },
                { id: "eligible", label: "Eligible" },
                { id: "ineligible", label: "Non-Eligible" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEligFilter(opt.id)}
                  className={`px-4 py-1.5 text-[14.5px] font-medium rounded-full transition-colors ${
                    eligFilter === opt.id
                      ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by job type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="inst-input w-auto bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl px-3.5 py-2 text-[14.5px] text-[var(--text-primary)]"
            >
              <option value="all">All Types</option>
              <option value="Full-Time">Full-Time</option>
              <option value="Internship">Internship</option>
              <option value="Both">Both</option>
            </select>

            <select
              aria-label="Filter by placement tier"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="inst-input w-auto bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl px-3.5 py-2 text-[14.5px] text-[var(--text-primary)]"
            >
              <option value="all">All Tiers</option>
              <option value="TIER_1">Tier 1 (&gt; ₹12 LPA)</option>
              <option value="TIER_2">Tier 2 (₹6–12 LPA)</option>
              <option value="TIER_3">Tier 3 (&lt; ₹6 LPA)</option>
              <option value="Internship">Internship</option>
            </select>

            <select
              aria-label="Sort drives"
              value={oppSort}
              onChange={(e) => setOppSort(e.target.value)}
              className="inst-input w-auto bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl px-3.5 py-2 text-[14.5px] text-[var(--text-primary)]"
            >
              <option value="date_asc">Date: Soonest</option>
              <option value="date_desc">Date: Latest</option>
              <option value="match_desc">Skill Match: High → Low</option>
              <option value="match_asc">Skill Match: Low → High</option>
            </select>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, role, skill, or tier..."
                className="inst-input pl-9 py-2 text-[14.5px]"
              />
            </div>
          </div>

          {/* Independently Scrollable & Contained Drive List on Desktop */}
          <div className="relative">
            <div className="lg:max-h-[64vh] lg:overflow-y-auto lg:overscroll-y-contain lg:pr-2 space-y-4 pb-4">
              {loading ? (
                <CardSkeleton count={3} />
              ) : filteredDrives.length === 0 ? (
                <div className="inst-card p-8 text-center text-[14.5px] text-[var(--text-muted)]">
                  No active drives match your current filters.
                </div>
              ) : (
                <div className="space-y-4">
              {filteredDrives.map((drive) => {
                const alreadyApplied = appliedDriveIds.has(drive.Internship_ID);
                const deadlinePassed = isDriveDeadlinePassed(drive.Deadline);
                const isClosed = isDriveClosed(drive);
                const isExpanded = expandedDriveId === drive.Internship_ID;
                const gap = skillGaps[drive.Internship_ID];
                const compText = formatComp(drive.Package_LPA, drive.Stipend) || "Not Disclosed";
                const monogram = getMonogram(drive.Company_Name);

                return (
                  <div key={drive.Internship_ID} className={`inst-card overflow-hidden hover:border-[var(--border-strong)] transition-colors ${isClosed ? "opacity-80" : ""}`}>
                    <div className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                      <div className="min-w-0 flex-1 flex items-start gap-4">
                        <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-primary)] font-serif-display text-[18px] font-medium flex items-center justify-center shrink-0">
                          {monogram}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                              {drive.Role}
                            </h3>
                            <span title={formatTierLabel(drive.Placement_Tier || drive.Job_Type)} className={`badge-base ${tierBadgeClass(drive.Placement_Tier)}`}>
                              {formatTierLabel(drive.Placement_Tier || drive.Job_Type, true)}
                            </span>
                            <StatusDotPill
                              status={isClosed ? "Closed" : drive.Is_Eligible ? "Eligible" : "Ineligible"}
                            />
                            {alreadyApplied && (
                              <span className="badge-base badge-verified inline-flex items-center gap-1">
                                <Check className="w-3 h-3" strokeWidth={2.25} />
                                Applied
                              </span>
                            )}
                          </div>
                          <div className="text-[15px] text-[var(--text-secondary)] mt-0.5">{drive.Company_Name}</div>

                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px] text-[var(--text-secondary)] mt-3">
                            <span className="inline-flex items-center gap-1.5">
                              <GraduationCap className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                              <span className="font-mono-data">≥ {Number(drive.Min_CGPA || 0).toFixed(2)}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Layers className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                              <span>
                                {Number(drive.Max_Backlogs ?? 0) === 0
                                  ? "0 Backlogs"
                                  : `≤ ${drive.Max_Backlogs} ${Number(drive.Max_Backlogs) === 1 ? "Backlog" : "Backlogs"}`}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                              <span>{formatBranches(drive.Allowed_Branches)}</span>
                            </span>
                            {drive.Deadline && (
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                <span className="font-mono-data">{formatDisplayDate(drive.Deadline)}</span>
                              </span>
                            )}
                          </div>

                          {!drive.Is_Eligible && (
                            <div
                              title={Array.isArray(drive.Reasons) ? drive.Reasons.join(" · ") : undefined}
                              className="mt-2.5 inline-flex items-center gap-1.5 text-[14px] text-[var(--lock-text)]"
                            >
                              <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                              <span>{summarizeLockReason(drive.Reasons)}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0 lg:min-w-[240px]">
                        <div className="font-serif-display text-[24px] font-medium text-[var(--text-primary)] leading-none tabular-nums">
                          {compText}
                        </div>

                        {!isClosed && drive.Is_Eligible && verifiedResumes.length > 0 && !alreadyApplied && (
                          <select
                            value={
                              selectedResumeByDrive[drive.Internship_ID] !== undefined
                                ? selectedResumeByDrive[drive.Internship_ID]
                                : defaultVerifiedResumeId
                            }
                            onChange={(e) =>
                              setSelectedResumeByDrive((prev) => ({
                                ...prev,
                                [drive.Internship_ID]: e.target.value,
                              }))
                            }
                            className="inst-input py-2 text-[13.5px]"
                          >
                            {verifiedResumes.map((r) => (
                              <option key={r.Resume_ID} value={r.Resume_ID}>
                                {r.Label} (Verified)
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="flex items-center gap-2 lg:justify-end">
                          <button
                            type="button"
                            onClick={() => toggleSkillGap(drive.Internship_ID)}
                            className="inst-btn-secondary py-2 px-4 text-[14.5px]"
                          >
                            Skill Match
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                            )}
                          </button>

                          {isClosed ? (
                            <button
                              type="button"
                              disabled
                              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[14.5px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)] opacity-75 cursor-not-allowed whitespace-nowrap"
                            >
                              <XCircle className="w-3.5 h-3.5 text-[var(--dot-rose)]" strokeWidth={1.75} />
                              {drive.Drive_Status === "Closed" ? "Drive Closed" : deadlinePassed ? "Deadline Passed" : "Drive Closed"}
                            </button>
                          ) : !drive.Is_Eligible ? (
                            <button
                              type="button"
                              disabled
                              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[14.5px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)] opacity-75 cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                              Locked
                            </button>
                          ) : alreadyApplied ? (
                            <div className="flex flex-col items-end gap-1">
                              <span className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[14.5px] font-medium bg-[var(--verified-bg)] border border-[var(--verified-border)] text-[var(--verified-text)]">
                                <Check className="w-3.5 h-3.5" strokeWidth={2.25} />
                                Applied
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab("applications");
                                  setSearchParams({ tab: "applications" });
                                }}
                                className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2 whitespace-nowrap"
                              >
                                View in Applications
                                <ArrowRight className="w-3 h-3" strokeWidth={1.75} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleApply(drive)}
                              disabled={applyingId === drive.Internship_ID}
                              className="inst-btn-primary py-2 px-5 text-[14.5px]"
                            >
                              {applyingId === drive.Internship_ID ? "Submitting..." : "Apply"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline Skill Match & Missing Requirements */}
                    {isExpanded && (
                      <div className="border-t border-[var(--border-default)] bg-[var(--bg-canvas)]/70 px-6 py-4">
                        <div className="text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] mb-3">
                          Skill Match &amp; Missing Requirements
                        </div>
                        {!gap ? (
                          <div className="text-[14.5px] text-[var(--text-muted)]">Calculating skill match...</div>
                        ) : gap.error ? (
                          <div className="text-[14.5px] text-[var(--danger-text)]">{gap.error}</div>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                            <MatchRing score={gap.match_score} />
                            <div className="flex-1 space-y-3">
                              <div className="w-full h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, Number(gap.match_score || 0)))}%`,
                                    backgroundColor: Number(gap.match_score || 0) >= 75 ? "var(--verified-text)" : "var(--brand-terracotta)",
                                  }}
                                />
                              </div>
                              <div>
                                <span className="text-[13.5px] font-medium text-[var(--text-secondary)] mr-2 tracking-[0.03em]">
                                  Matched Skills:
                                </span>
                                {gap.matched_skills && gap.matched_skills.length > 0 ? (
                                  <span className="inline-flex flex-wrap gap-1.5">
                                    {gap.matched_skills.map((s) => (
                                      <span key={s} className="badge-base badge-verified">
                                        {s}
                                      </span>
                                    ))}
                                  </span>
                                ) : (
                                  <span className="text-[13.5px] text-[var(--text-muted)]">None matched yet</span>
                                )}
                              </div>
                              <div>
                                <span className="text-[13.5px] font-medium text-[var(--text-secondary)] mr-2 tracking-[0.03em]">
                                  Missing Requirements:
                                </span>
                                {gap.missing_skills && gap.missing_skills.length > 0 ? (
                                  <span className="inline-flex flex-wrap gap-1.5">
                                    {gap.missing_skills.map((s) => (
                                      <span key={s} className="badge-base badge-warning">
                                        {s}
                                      </span>
                                    ))}
                                  </span>
                                ) : (
                                  <span className="text-[13.5px] text-[var(--verified-text)]">
                                    All listed requirements covered
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
                </div>
              )}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none hidden lg:block absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[var(--bg-canvas)] to-transparent"
            />
          </div>
        </div>
      )}

      {/* TAB 2: APPLICATIONS - Independently Scrollable Cards */}
      {activeTab === "applications" && (
        <div className="relative">
          <div className="lg:max-h-[64vh] lg:overflow-y-auto lg:overscroll-y-contain lg:pr-2 space-y-4 pb-4">
            {loading ? (
              <CardSkeleton count={3} />
            ) : sortedApplications.length === 0 ? (
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] py-12 px-6 text-center flex flex-col items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center">
                  <ClipboardCheck className="w-5 h-5 text-[var(--text-muted)]" strokeWidth={1.6} />
                </div>
                <div className="font-serif-display text-[22px] font-medium text-[var(--text-primary)]">
                  No applications submitted yet
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("opportunities");
                    setSearchParams({});
                  }}
                  className="inst-btn-secondary py-2 px-5 text-[14.5px]"
                >
                  Browse Opportunities
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            ) : (
              sortedApplications.map((app) => {
              const isRejected = app.Status === "Rejected";
              const curIdx = PIPELINE_STAGES.indexOf(app.Status);
              const compText = formatComp(app.Package_LPA, app.Stipend);

              return (
                <div
                  key={app.App_ID}
                  className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 transition-colors"
                >
                  {/* Left Block */}
                  <div className="min-w-0 flex-1 flex items-start gap-4">
                    <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-primary)] font-serif-display text-[18px] font-medium flex items-center justify-center shrink-0">
                      {getMonogram(app.Company_Name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                          {app.Role}
                        </h3>
                        <span title={formatTierLabel(app.Placement_Tier || app.Job_Type)} className={`badge-base ${tierBadgeClass(app.Placement_Tier)}`}>
                          {formatTierLabel(app.Placement_Tier || app.Job_Type, true)}
                        </span>
                      </div>
                      <div className="text-[15px] text-[var(--text-secondary)] mt-0.5">
                        {app.Company_Name}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px] text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                          <span>{app.Resume_Label || "-"}</span>
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <Target className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                          <span className="font-mono-data text-[var(--text-primary)]">
                            {app.Resume_Match_Score != null
                              ? `${Math.round(Number(app.Resume_Match_Score))}%`
                              : "-"}
                          </span>
                          {app.Resume_Match_Score != null && (
                            <span className="w-9 h-1.5 rounded-full bg-[var(--track-bg)] overflow-hidden inline-block">
                              <span
                                className="block h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, Math.max(0, Number(app.Resume_Match_Score)))}%`,
                                  backgroundColor:
                                    Number(app.Resume_Match_Score) >= 75
                                      ? "var(--dot-sage)"
                                      : "var(--brand-terracotta)",
                                }}
                              />
                            </span>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                          <span className="font-mono-data">{formatDisplayDate(app.Apply_Date)}</span>
                        </span>
                      </div>

                      {isRejected && (app.Notes || app.Reviewed_At) && (
                        <div className="mt-3 border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 px-3 py-2 rounded-r-lg text-[13.5px] text-[var(--text-secondary)] space-y-0.5">
                          {app.Reviewed_At && (
                            <div className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                              Reviewed {formatDisplayDate(app.Reviewed_At)}
                            </div>
                          )}
                          {app.Notes && <div>{app.Notes}</div>}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Block: Optional Compensation + Dot-and-Line Stage Stepper */}
                  <div className="flex flex-col lg:items-end gap-3 shrink-0">
                    {compText && (
                      <div className="font-serif-display text-[21px] font-medium text-[var(--text-primary)] leading-none tabular-nums">
                        {compText}
                      </div>
                    )}

                    {isRejected ? (
                      <StatusDotPill status="Rejected" />
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {PIPELINE_STAGES.map((st, idx) => {
                          const isCurrent = curIdx === idx;
                          const isCompleted = curIdx > idx;
                          const label = st === "Interview" ? "Shortlisted" : st;
                          return (
                            <React.Fragment key={st}>
                              {isCurrent ? (
                                <span className="inline-flex items-center gap-2 text-[14px] font-medium px-3.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] whitespace-nowrap">
                                  <span
                                    aria-hidden="true"
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{
                                      backgroundColor:
                                        st === "Selected"
                                          ? "var(--dot-sage)"
                                          : "var(--brand-terracotta)",
                                    }}
                                  />
                                  {label}
                                </span>
                              ) : isCompleted ? (
                                <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
                                  <CheckCircle2
                                    className="w-4 h-4 shrink-0"
                                    strokeWidth={1.75}
                                    style={{ color: "var(--dot-sage)" }}
                                  />
                                  {label}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-[14px] text-[var(--text-muted)] whitespace-nowrap">
                                  <span
                                    aria-hidden="true"
                                    className="w-2 h-2 rounded-full bg-[var(--border-strong)] shrink-0"
                                  />
                                  {label}
                                </span>
                              )}
                              {idx < PIPELINE_STAGES.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  className="w-6 h-px bg-[var(--border-default)] shrink-0"
                                />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none hidden lg:block absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[var(--bg-canvas)] to-transparent"
          />
        </div>
      )}

      {/* TAB 3: OFFERS - Independently Scrollable Offer Cards */}
      {activeTab === "offers" && (
        <div className="relative">
          <div className="lg:max-h-[64vh] lg:overflow-y-auto lg:overscroll-y-contain lg:pr-2 space-y-7 pb-4">
          {/* On-Campus */}
          <section className="space-y-4">
            <div className="flex items-center gap-2.5">
              <h2 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                On-Campus
              </h2>
              <span className="px-3 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
                {onCampusOffers.length}
              </span>
            </div>

            {onCampusOffers.length === 0 ? (
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] py-10 text-center text-[15px] text-[var(--text-muted)]">
                No on-campus offers yet.
              </div>
            ) : (
              <div className="space-y-4">
                {onCampusOffers.map((o) => {
                  const compText = formatComp(o.Package_LPA, o.Stipend) || "-";
                  return (
                    <div
                      key={o.App_ID}
                      className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 transition-colors"
                    >
                      <div className="min-w-0 flex-1 flex items-start gap-4">
                        <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-primary)] font-serif-display text-[18px] font-medium flex items-center justify-center shrink-0">
                          {getMonogram(o.Company_Name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                              {o.Role}
                            </h3>
                            <span title={formatTierLabel(o.Placement_Tier)} className={`badge-base ${tierBadgeClass(o.Placement_Tier)}`}>
                              {formatTierLabel(o.Placement_Tier, true)}
                            </span>
                            <StatusDotPill status="Selected" />
                          </div>
                          <div className="text-[15px] text-[var(--text-secondary)] mt-0.5">
                            {o.Company_Name}
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px] text-[var(--text-secondary)]">
                            <span className="inline-flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                              <span>Campus Drive</span>
                            </span>
                            {o.Apply_Date && (
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                <span className="font-mono-data">{formatDisplayDate(o.Apply_Date)}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="font-serif-display text-[26px] font-medium text-[var(--text-primary)] leading-none tabular-nums shrink-0">
                        {compText}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Direct / Off-Campus */}
          <section className="space-y-4">
            <div className="flex items-center gap-2.5">
              <h2 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                Direct / Off-Campus
              </h2>
              <span className="px-3 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
                {offers.length}
              </span>
            </div>

            {offers.length === 0 ? (
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] py-10 text-center text-[15px] text-[var(--text-muted)]">
                No direct or off-campus offers reported.
              </div>
            ) : (
              <div className="space-y-4">
                {offers.map((off) => {
                  const compText = formatComp(off.Package_LPA, off.Stipend_Monthly) || "-";
                  return (
                    <div
                      key={off.Offer_ID}
                      className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 transition-colors"
                    >
                      <div className="min-w-0 flex-1 flex items-start gap-4">
                        <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-primary)] font-serif-display text-[18px] font-medium flex items-center justify-center shrink-0">
                          {getMonogram(off.Company_Name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                              {off.Role}
                            </h3>
                            <span title={formatTierLabel(off.Placement_Tier)} className={`badge-base ${tierBadgeClass(off.Placement_Tier)}`}>
                              {formatTierLabel(off.Placement_Tier, true)}
                            </span>
                            <StatusDotPill
                              status={off.Status}
                              label={offerStatusLabel(off.Status)}
                            />
                          </div>
                          <div className="text-[15px] text-[var(--text-secondary)] mt-0.5">
                            {off.Company_Name}
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px] text-[var(--text-secondary)]">
                            <span className="inline-flex items-center gap-1.5">
                              <Briefcase className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                              <span>{off.Offer_Type}</span>
                            </span>
                            {off.Created_At && (
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                <span className="font-mono-data">{formatDisplayDate(off.Created_At)}</span>
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                api
                                  .downloadOfferLetter(off.Offer_ID, `offer_${off.Offer_ID}.pdf`)
                                  .catch((err) => setBanner({ type: "error", message: err.message }))
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-primary)] transition-colors"
                            >
                              <FileDown className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                              Proof PDF
                            </button>
                          </div>

                          {off.Status === "Rejected" ? (
                            <div className="mt-3 border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 px-3 py-2 rounded-r-lg text-[13.5px] text-[var(--text-secondary)] space-y-0.5">
                              {off.Reviewed_At && (
                                <div className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                                  Reviewed {formatDisplayDate(off.Reviewed_At)}
                                </div>
                              )}
                              <div>{off.Admin_Remarks || "Rejected by placement cell."}</div>
                            </div>
                          ) : (
                            off.Admin_Remarks && (
                              <div className="mt-2 text-[14.5px] text-[var(--text-muted)]">
                                {off.Admin_Remarks}
                              </div>
                            )
                          )}
                        </div>
                      </div>

                      <div className="font-serif-display text-[26px] font-medium text-[var(--text-primary)] leading-none tabular-nums shrink-0">
                        {compText}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none hidden lg:block absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[var(--bg-canvas)] to-transparent"
          />
        </div>
      )}
      </div>

      {/* Report Direct Offer Modal */}
      <Modal
        open={offerModalOpen}
        onClose={() => setOfferModalOpen(false)}
        title="Report Direct Offer"
        maxWidth="max-w-[480px]"
        busy={submittingOffer}
      >
        <form onSubmit={handleOfferSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Company Name
            </label>
            <input
              type="text"
              required
              value={offerForm.company_name}
              onChange={(e) => setOfferForm({ ...offerForm, company_name: e.target.value })}
              className="inst-input"
            />
          </div>
          <div>
            <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Role Title
            </label>
            <input
              type="text"
              required
              value={offerForm.role}
              onChange={(e) => setOfferForm({ ...offerForm, role: e.target.value })}
              className="inst-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
                Offer Type
              </label>
              <select
                value={offerForm.offer_type}
                onChange={(e) => setOfferForm({ ...offerForm, offer_type: e.target.value })}
                className="inst-input"
              >
                <option value="Full-Time">Full-Time</option>
                <option value="Internship">Internship</option>
              </select>
            </div>
            {offerForm.offer_type === "Full-Time" ? (
              <div>
                <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
                  Package (LPA)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={offerForm.package_lpa}
                  onChange={(e) => setOfferForm({ ...offerForm, package_lpa: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
                  Stipend / Month (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={offerForm.stipend_monthly}
                  onChange={(e) => setOfferForm({ ...offerForm, stipend_monthly: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-[13.5px] px-3 py-2 bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-[6px]">
            <span className="text-[var(--text-secondary)]">Classified Placement Tier</span>
            <span className={`badge-base ${tierBadgeClass(previewTier)}`}>{previewTier}</span>
          </div>

          <div>
            <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Offer Letter PDF
            </label>
            <input
              type="file"
              accept=".pdf"
              required
              onChange={(e) =>
                setOfferForm({ ...offerForm, offer_letter_pdf: e.target.files[0] || null })
              }
              className="inst-input text-[13.5px]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              disabled={submittingOffer}
              onClick={() => setOfferModalOpen(false)}
              className="inst-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={submittingOffer} className="inst-btn-primary">
              {submittingOffer ? "Submitting..." : "Submit for Verification"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
