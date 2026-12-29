import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Target,
  Video,
  X,
} from "lucide-react";
import api from "../api";
import { useToast } from "../context/ToastContext";
import { formatTierLabel, isPlacedTier, isPremierTier } from "../constants/branches";
import UserAvatar from "./UserAvatar";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "applications", label: "Applications" },
  { id: "interviews", label: "Interviews" },
  { id: "offers", label: "Direct Offers" },
  { id: "eligible", label: "Eligible Drives" },
];

const EMPTY_COUNTS = {
  applied: 0,
  shortlisted: 0,
  selected: 0,
  selected_on_campus: 0,
  direct_offers_approved: 0,
  rejected: 0,
  applications_rejected: 0,
  direct_offers_rejected: 0,
  direct_offers_pending: 0,
  interview_callups: 0,
  upcoming_interviews: 0,
  eligible_drives: 0,
  eligible_unapplied: 0,
};

function formatDate(val) {
  if (!val) return "-";
  const str = String(val).trim();
  // Preserve YYYY-MM-DD calendar dates without UTC timezone shifting
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    const localDate = new Date(Number(y), Number(m) - 1, Number(d));
    if (!Number.isNaN(localDate.getTime())) {
      return localDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    }
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str.slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatTimeWindow(startIso, endIso) {
  if (!startIso) return "-";
  const s = new Date(startIso);
  if (Number.isNaN(s.getTime())) return String(startIso);
  const t1 = s.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (!endIso) return t1;
  const e = new Date(endIso);
  if (Number.isNaN(e.getTime())) return t1;
  const t2 = e.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${t1} - ${t2}`;
}

function formatComp(lpa, stipend) {
  if (lpa != null && lpa !== "") return `₹${Number(lpa).toFixed(2)} LPA`;
  if (stipend != null && stipend !== "") return `₹${Number(stipend).toLocaleString("en-IN")}/mo`;
  return "-";
}

function formatPanelLabel(rawPanelName, companyName) {
  const panel = String(rawPanelName || "").trim();
  const match = /^panel\s+([a-z])$/i.exec(panel);
  if (match) {
    const idx = match[1].toUpperCase().charCodeAt(0) - 64;
    return companyName ? `${companyName} · Interviewer ${idx}` : `Interviewer ${idx}`;
  }
  if (!panel) return companyName ? `${companyName} · Interviewer 1` : "Interviewer 1";
  return panel;
}

function TierPill({ tier }) {
  const label = formatTierLabel(tier || "None", true);
  if (isPremierTier(tier)) {
    return (
      <span
        title={formatTierLabel(tier)}
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap"
        style={{
          backgroundColor: "var(--super-dream-bg)",
          borderColor: "var(--super-dream-border)",
          color: "var(--super-dream-text)",
        }}
      >
        {label}
      </span>
    );
  }
  const placed = isPlacedTier(tier);
  return (
    <span
      title={formatTierLabel(tier || "None")}
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--bg-elevated)] border-[var(--border-default)] text-[var(--text-primary)] whitespace-nowrap"
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: placed ? "var(--dot-sage)" : "var(--text-muted)" }}
      />
      <span>{label}</span>
    </span>
  );
}

function StatusDotPill({ status }) {
  const display = status === "Interview" ? "Shortlisted" : status || "Pending";
  if (status === "Rejected") {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap"
        style={{
          backgroundColor: "var(--rejected-bg)",
          borderColor: "var(--rejected-border)",
          color: "var(--rejected-text)",
        }}
      >
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "var(--dot-rose)" }} />
        <span>{display}</span>
      </span>
    );
  }
  if (status === "Selected" || status === "Approved") {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap"
        style={{
          backgroundColor: "var(--verified-bg)",
          borderColor: "var(--verified-border)",
          color: "var(--verified-text)",
        }}
      >
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "var(--dot-sage)" }} />
        <span>{display}</span>
      </span>
    );
  }
  if (status === "Interview" || status === "Pending") {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap"
        style={{
          backgroundColor: "var(--warning-bg)",
          borderColor: "var(--warning-border)",
          color: "var(--warning-text)",
        }}
      >
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "var(--dot-ochre)" }} />
        <span>{display}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--bg-elevated)] border-[var(--border-default)] text-[var(--text-secondary)] whitespace-nowrap">
      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "var(--text-muted)" }} />
      <span>{display}</span>
    </span>
  );
}

function SummarySkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-[88px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)]"
          />
        ))}
      </div>
      <div className="h-9 w-full rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)]" />
      <div className="space-y-2.5">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-7 w-full rounded-lg bg-[var(--bg-elevated)]" />
        ))}
      </div>
    </div>
  );
}

export default function StudentSummaryModal({ open, studentId, previewStudent, onClose }) {
  if (!open || !studentId) return null;
  return (
    <StudentSummaryModalInner
      key={studentId}
      studentId={studentId}
      previewStudent={previewStudent}
      onClose={onClose}
    />
  );
}

function StudentSummaryModalInner({ studentId, previewStudent, onClose }) {
  const toast = useToast();
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const reqIdRef = useRef(0);

  const [activeTab, setActiveTab] = useState("overview");
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchSummary = useCallback(
    async (targetId, force = false) => {
      if (!targetId) return;
      const reqId = ++reqIdRef.current;
      if (force) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const res = await api.getStudentSummary(targetId, force ? { force: true } : {});
        if (reqId !== reqIdRef.current) return;
        setSummary(res.data || null);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        const msg = err.message || "Failed to load student placement summary.";
        setError(msg);
        if (force) {
          toast.error(msg);
        }
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [toast]
  );

  useEffect(() => {
    let active = true;
    const reqId = ++reqIdRef.current;
    api
      .getStudentSummary(studentId, {})
      .then((res) => {
        if (!active || reqId !== reqIdRef.current) return;
        setSummary(res.data || null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active || reqId !== reqIdRef.current) return;
        setError(err.message || "Failed to load student placement summary.");
        setLoading(false);
      });
    return () => {
      active = false;
      reqIdRef.current += 1;
    };
  }, [studentId]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (closeBtnRef.current) {
      closeBtnRef.current.focus();
    }

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        previouslyFocused.focus();
      }
    };
  }, [onClose]);

  const student = (summary && summary.student) || previewStudent || {};
  const counts = useMemo(() => (summary && summary.counts) || EMPTY_COUNTS, [summary]);
  const applications = useMemo(() => (summary && summary.applications) || [], [summary]);
  const interviews = useMemo(() => (summary && summary.interviews) || [], [summary]);
  const directOffers = useMemo(() => (summary && summary.direct_offers) || [], [summary]);
  const eligibleDrives = useMemo(() => (summary && summary.eligible_drives) || [], [summary]);

  const pipelineRows = useMemo(() => {
    const rows = [
      { label: "Eligible Drives", value: counts.eligible_drives, color: "var(--text-secondary)" },
      { label: "Applied", value: counts.applied, color: "var(--text-primary)" },
      { label: "Shortlisted", value: counts.shortlisted, color: "var(--dot-ochre)" },
      { label: "Interview Call-ups", value: counts.interview_callups, color: "var(--brand-terracotta)" },
      { label: "Selected", value: counts.selected, color: "var(--dot-sage)" },
      { label: "Rejected", value: counts.rejected, color: "var(--dot-rose)" },
    ];
    const maxVal = Math.max(1, ...rows.map((r) => Number(r.value || 0)));
    return rows.map((r) => ({
      ...r,
      widthPct: r.value > 0 ? Math.max(6, Math.round((r.value / maxVal) * 100)) : 0,
    }));
  }, [counts]);

  const recentActivity = useMemo(() => {
    const items = [
      ...applications.map((a) => ({
        key: `app-${a.Application_ID}`,
        kind: "Application",
        title: `${a.Company_Name} - ${a.Role}`,
        status: a.Status,
        date: a.Reviewed_At || a.Applied_At,
        tab: "applications",
      })),
      ...interviews.map((sl) => ({
        key: `int-${sl.Slot_ID}`,
        kind: `${sl.Round_Name || "Interview"} Slot`,
        title: `${sl.Company_Name} - ${sl.Role}`,
        status: sl.Application_Status === "Selected" || sl.Application_Status === "Rejected" ? sl.Application_Status : "Interview",
        date: sl.Start_Time || sl.Created_At,
        tab: "interviews",
      })),
      ...directOffers.map((o) => ({
        key: `off-${o.Offer_ID}`,
        kind: "Direct Offer",
        title: `${o.Company_Name} - ${o.Role}`,
        status: o.Status,
        date: o.Reviewed_At || o.Created_At,
        tab: "offers",
      })),
    ];
    return items
      .sort((a, b) => (new Date(b.date || 0).getTime() || 0) - (new Date(a.date || 0).getTime() || 0))
      .slice(0, 5);
  }, [applications, interviews, directOffers]);

  const kpiTiles = [
    {
      id: "applied",
      label: "Applied",
      value: counts.applied,
      sub: "on-campus drives",
      accent: "var(--text-primary)",
      border: "var(--border-default)",
      tab: "applications",
    },
    {
      id: "shortlisted",
      label: "Shortlisted",
      value: counts.shortlisted,
      sub: "active rounds",
      accent: counts.shortlisted > 0 ? "var(--dot-ochre)" : "var(--text-primary)",
      border: counts.shortlisted > 0 ? "var(--warning-border)" : "var(--border-default)",
      tab: "applications",
    },
    {
      id: "selected",
      label: "Selected",
      value: counts.selected,
      sub: `${counts.selected_on_campus} on-campus · ${counts.direct_offers_approved} direct`,
      accent: counts.selected > 0 ? "var(--dot-sage)" : "var(--text-primary)",
      border: counts.selected > 0 ? "var(--verified-border)" : "var(--border-default)",
      tab: counts.direct_offers_approved > 0 && counts.selected_on_campus === 0 ? "offers" : "applications",
    },
    {
      id: "rejected",
      label: "Rejected",
      value: counts.rejected,
      sub: `${counts.applications_rejected} app · ${counts.direct_offers_rejected} direct`,
      accent: counts.rejected > 0 ? "var(--dot-rose)" : "var(--text-primary)",
      border: counts.rejected > 0 ? "var(--rejected-border)" : "var(--border-default)",
      tab: counts.direct_offers_rejected > 0 && counts.applications_rejected === 0 ? "offers" : "applications",
    },
    {
      id: "interviews",
      label: "Interview Call-ups",
      value: counts.interview_callups,
      sub: `${counts.upcoming_interviews} upcoming`,
      accent: counts.interview_callups > 0 ? "var(--brand-terracotta)" : "var(--text-primary)",
      border: counts.interview_callups > 0 ? "var(--super-dream-border)" : "var(--border-default)",
      tab: "interviews",
    },
    {
      id: "eligible",
      label: "Eligible Drives",
      value: counts.eligible_drives,
      sub: `${counts.eligible_unapplied} unapplied`,
      accent: "var(--text-primary)",
      border: "var(--border-strong)",
      tab: "eligible",
    },
  ];

  const tabCounts = {
    overview: null,
    applications: applications.length,
    interviews: interviews.length,
    offers: directOffers.length,
    eligible: eligibleDrives.length,
  };

  const skills = Array.isArray(student.Skills)
    ? student.Skills
    : String(student.Skills || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        className="max-w-3xl w-full max-h-[88vh] flex flex-col rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
      >
        {/* Compact Non-Scrolling Header */}
        <div className="px-6 py-4 border-b border-[var(--border-default)] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <UserAvatar
              kind="student"
              id={student.Student_ID || studentId}
              name={student.Name}
              hasPhoto={Boolean(student.has_photo)}
              photoVersion={student.photo_updated_at || ""}
              size="md"
              className="border-[var(--border-strong)] mt-0.5"
            />
            <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id={titleId}
                className="font-serif-display text-[26px] font-medium leading-tight text-[var(--text-primary)]"
              >
                {student.Name || "Student Summary"}
              </h2>
              {student.USN && (
                <span className="font-mono-data text-[12.5px] px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-secondary)] whitespace-nowrap">
                  {student.USN}
                </span>
              )}
              <TierPill tier={student.Highest_Offer_Tier} />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">{student.Dept || "-"}</span>
              {student.Batch_Year && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="font-mono-data">Batch {student.Batch_Year}</span>
                </>
              )}
              <span className="text-[var(--text-muted)]">·</span>
              <span className="font-mono-data">
                {student.CGPA != null ? Number(student.CGPA).toFixed(2) : "-"} CGPA
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="font-mono-data">
                {student.Active_Backlogs ?? 0}{" "}
                {Number(student.Active_Backlogs ?? 0) === 1 ? "Backlog" : "Backlogs"}
              </span>
              {student.Email && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="truncate max-w-[260px]" title={student.Email}>
                    {student.Email}
                  </span>
                </>
              )}
              {summary && student.has_verified_resume && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap"
                    style={{ color: "var(--verified-text)" }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    Verified Resume
                  </span>
                </>
              )}
              </div>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close summary dialog"
            className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="px-6 py-5 overflow-y-auto min-h-0 flex-1 space-y-5">
          {loading ? (
            <SummarySkeleton />
          ) : error && !summary ? (
            <div className="rounded-2xl border border-[var(--border-default)] border-l-2 border-l-[#C96868] bg-[var(--bg-elevated)]/50 p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[14.5px] text-[var(--text-primary)] min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--dot-rose)" }} strokeWidth={1.75} />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchSummary(studentId, true)}
                className="inst-btn-secondary py-1.5 px-4 text-[13.5px]"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* 6 Compact KPI Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {kpiTiles.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => setActiveTab(tile.tab)}
                    className="text-left rounded-xl bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)] px-4 py-3 border transition-colors"
                    style={{ borderColor: tile.border }}
                  >
                    <div className="text-[12px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                      {tile.label}
                    </div>
                    <div
                      className="mt-1 font-mono-data text-[22px] font-semibold leading-none tabular-nums"
                      style={{ color: tile.accent }}
                    >
                      {tile.value}
                    </div>
                    <div className="mt-1.5 text-[12.5px] text-[var(--text-secondary)] truncate">
                      {tile.sub}
                    </div>
                  </button>
                ))}
              </div>

              {/* Compact Tab Strip */}
              <div className="overflow-x-auto max-w-full">
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)]">
                  {TABS.map((tab) => {
                    const active = activeTab === tab.id;
                    const c = tabCounts[tab.id];
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13.5px] font-medium whitespace-nowrap transition-colors ${
                          active
                            ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] font-semibold"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <span>{tab.label}</span>
                        {c !== null && (
                          <span
                            className={`font-mono-data text-[12px] px-1.5 py-0.5 rounded-full leading-none ${
                              active
                                ? "bg-[var(--brand-primary-fg)]/15 text-[var(--brand-primary-fg)]"
                                : "bg-[var(--bg-surface)] text-[var(--text-muted)]"
                            }`}
                          >
                            {c}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab Content */}
              {activeTab === "overview" && (
                <div className="space-y-5">
                  {/* Visual Placement Pipeline Bars */}
                  <section className="rounded-xl bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif-display text-[19px] font-medium text-[var(--text-primary)]">
                        Placement Pipeline
                      </h3>
                      {counts.direct_offers_pending > 0 && (
                        <span className="font-mono-data text-[12.5px] text-[var(--warning-text)]">
                          {counts.direct_offers_pending} offer pending review
                        </span>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {pipelineRows.map((row) => (
                        <div key={row.label} className="grid grid-cols-[136px_1fr_36px] items-center gap-3">
                          <span className="text-[13.5px] text-[var(--text-secondary)] truncate">
                            {row.label}
                          </span>
                          <div className="h-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{ width: `${row.widthPct}%`, backgroundColor: row.color }}
                            />
                          </div>
                          <span className="font-mono-data text-[13.5px] font-medium text-right text-[var(--text-primary)] tabular-nums">
                            {row.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Skills */}
                  <section className="space-y-2">
                    <h3 className="text-[13.5px] font-medium text-[var(--text-secondary)]">
                      Skills ({skills.length})
                    </h3>
                    {skills.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {skills.map((skill, idx) => (
                          <span
                            key={`${skill}-${idx}`}
                            className="px-2.5 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13px] text-[var(--text-primary)]"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[13.5px] text-[var(--text-muted)]">No skills recorded yet.</div>
                    )}
                  </section>

                  {/* Latest Activity Highlights */}
                  <section className="space-y-2.5">
                    <h3 className="text-[13.5px] font-medium text-[var(--text-secondary)]">
                      Recent Activity
                    </h3>
                    {recentActivity.length === 0 ? (
                      <div className="rounded-xl bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] px-4 py-6 text-center text-[13.5px] text-[var(--text-muted)]">
                        No applications, interviews, or direct offers recorded yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {recentActivity.map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => setActiveTab(item.tab)}
                            className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)]/50 hover:bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                                {item.title}
                              </div>
                              <div className="text-[12.5px] text-[var(--text-muted)] font-mono-data">
                                {item.kind} · {formatDate(item.date)}
                              </div>
                            </div>
                            <StatusDotPill status={item.status} />
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeTab === "applications" && (
                <div className="space-y-3">
                  {applications.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] px-4 py-10 text-center text-[14px] text-[var(--text-muted)]">
                      No on-campus applications submitted yet.
                    </div>
                  ) : (
                    applications.map((app) => (
                      <div
                        key={app.Application_ID}
                        className="rounded-xl bg-[var(--bg-elevated)]/50 border border-[var(--border-default)] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[15px] font-medium text-[var(--text-primary)]">
                                {app.Company_Name} - {app.Role}
                              </span>
                              <TierPill tier={app.Placement_Tier} />
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                              <span className="inline-flex items-center gap-1">
                                <Briefcase className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {app.Drive_Type}
                              </span>
                              {app.Match_Score != null && (
                                <span className="inline-flex items-center gap-1 font-mono-data">
                                  <Target className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                  {Math.round(Number(app.Match_Score))}% match
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 font-mono-data">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {formatDate(app.Applied_At)}
                              </span>
                            </div>
                          </div>
                          <StatusDotPill status={app.Status} />
                        </div>

                        {app.Status === "Rejected" && (app.Notes || app.Reviewed_At) && (
                          <div className="border-l-2 border-l-[#C96868] bg-[var(--bg-surface)] px-3 py-2 rounded-r-lg text-[13px] text-[var(--text-secondary)] space-y-0.5">
                            {app.Reviewed_At && (
                              <div className="font-mono-data text-[12px] text-[var(--text-muted)]">
                                Reviewed {formatDate(app.Reviewed_At)}
                                {app.Reviewed_By_Name ? ` by ${app.Reviewed_By_Name}` : ""}
                              </div>
                            )}
                            {app.Notes && <div>{app.Notes}</div>}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "interviews" && (
                <div className="space-y-3">
                  {interviews.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] px-4 py-10 text-center text-[14px] text-[var(--text-muted)]">
                      No interview slots scheduled for this student.
                    </div>
                  ) : (
                    interviews.map((sl) => {
                      const venue = sl.Location_Or_Link || "";
                      const isUrl = /^https?:\/\//i.test(venue.trim());
                      return (
                        <div
                          key={sl.Slot_ID}
                          className="rounded-xl bg-[var(--bg-elevated)]/50 border border-[var(--border-default)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[15px] font-medium text-[var(--text-primary)]">
                                {sl.Company_Name} - {sl.Role}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                                {sl.Round_Name}
                              </span>
                              {(sl.Application_Status === "Selected" || sl.Application_Status === "Rejected") && (
                                <StatusDotPill status={sl.Application_Status} />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                              <span className="inline-flex items-center gap-1 font-mono-data">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {formatDate(sl.Date || sl.Start_Time)}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono-data">
                                <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {formatTimeWindow(sl.Start_Time, sl.End_Time)}
                              </span>
                              <span className="truncate max-w-[200px]">
                                {formatPanelLabel(sl.Panel_Name, sl.Company_Name)}
                              </span>
                            </div>
                          </div>

                          {venue &&
                            (isUrl ? (
                              <a
                                href={venue.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[13px] text-[var(--brand-terracotta)] hover:underline shrink-0"
                              >
                                <Video className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                                Meet Link
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] shrink-0">
                                <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {venue}
                              </span>
                            ))}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {activeTab === "offers" && (
                <div className="space-y-3">
                  {directOffers.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] px-4 py-10 text-center text-[14px] text-[var(--text-muted)]">
                      No direct or off-campus offers reported.
                    </div>
                  ) : (
                    directOffers.map((off) => (
                      <div
                        key={off.Offer_ID}
                        className="rounded-xl bg-[var(--bg-elevated)]/50 border border-[var(--border-default)] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[15px] font-medium text-[var(--text-primary)]">
                                {off.Company_Name} - {off.Role}
                              </span>
                              <TierPill tier={off.Placement_Tier} />
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                              <span className="inline-flex items-center gap-1">
                                <Award className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {off.Offer_Type}
                              </span>
                              <span className="font-mono-data font-medium text-[var(--text-primary)]">
                                {formatComp(off.Package_LPA, off.Stipend_Monthly)}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono-data">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                {formatDate(off.Reviewed_At || off.Created_At)}
                              </span>
                            </div>
                          </div>
                          <StatusDotPill status={off.Status} />
                        </div>

                        {off.Status === "Rejected" ? (
                          <div className="border-l-2 border-l-[#C96868] bg-[var(--bg-surface)] px-3 py-2 rounded-r-lg text-[13px] text-[var(--text-secondary)] space-y-0.5">
                            {off.Reviewed_At && (
                              <div className="font-mono-data text-[12px] text-[var(--text-muted)]">
                                Reviewed {formatDate(off.Reviewed_At)}
                                {off.Reviewed_By_Name ? ` by ${off.Reviewed_By_Name}` : ""}
                              </div>
                            )}
                            <div>{off.Admin_Remarks || "Rejected by placement cell."}</div>
                          </div>
                        ) : (
                          off.Admin_Remarks && (
                            <div className="text-[13px] text-[var(--text-muted)]">
                              {off.Admin_Remarks}
                            </div>
                          )
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "eligible" && (
                <div className="space-y-3">
                  {eligibleDrives.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] px-4 py-10 text-center text-[14px] text-[var(--text-muted)]">
                      No open eligible drives currently available for this student.
                    </div>
                  ) : (
                    eligibleDrives.map((d) => (
                      <div
                        key={d.Internship_ID}
                        className="rounded-xl bg-[var(--bg-elevated)]/50 border border-[var(--border-default)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] font-medium text-[var(--text-primary)]">
                              {d.Company_Name} - {d.Role}
                            </span>
                            <TierPill tier={d.Placement_Tier} />
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                            <span>{d.Drive_Type}</span>
                            <span className="font-mono-data font-medium text-[var(--text-primary)]">
                              {formatComp(d.Package_LPA, d.Stipend)}
                            </span>
                            {d.Deadline && (
                              <span className="inline-flex items-center gap-1 font-mono-data">
                                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                Due {formatDate(d.Deadline)}
                              </span>
                            )}
                          </div>
                        </div>

                        {d.Has_Applied ? (
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap shrink-0"
                            style={{
                              backgroundColor: "var(--verified-bg)",
                              borderColor: "var(--verified-border)",
                              color: "var(--verified-text)",
                            }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                            Applied
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                            Not Applied
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Quiet Utility Footer */}
        <div className="px-6 py-3 border-t border-[var(--border-default)] flex items-center justify-between gap-3 shrink-0 bg-[var(--bg-surface)]">
          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => fetchSummary(studentId, true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} strokeWidth={1.75} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inst-btn-secondary py-1.5 px-4 text-[13.5px]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
