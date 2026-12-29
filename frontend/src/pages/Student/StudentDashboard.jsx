import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Award,
  Bell,
  Briefcase,
  Calendar,
  CheckCheck,
  ClipboardCheck,
  Megaphone,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import TableSkeleton from "../../components/TableSkeleton";
import UserAvatar from "../../components/UserAvatar";
import api, { getStoredUser, updateStoredUser } from "../../api";
import { formatTierLabel } from "../../constants/branches";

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

function formatSlotTime(startIso, endIso) {
  if (!startIso) return { datePart: "-", timePart: "" };
  const s = new Date(startIso);
  const e = endIso ? new Date(endIso) : null;
  if (Number.isNaN(s.getTime())) return { datePart: String(startIso), timePart: "" };
  const datePart = s.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const t1 = s.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  const t2 =
    e && !Number.isNaN(e.getTime())
      ? e.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })
      : "";
  return { datePart, timePart: t2 ? `${t1} – ${t2}` : t1 };
}

function formatAlertDate(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function getCategoryMeta(category) {
  const key = String(category || "").toLowerCase();
  if (key.includes("interview")) {
    return {
      group: "Interviews",
      icon: Calendar,
      subMeta: "Interview · RNSIT Placement Cell",
      actionLabel: "View Applications",
      actionTo: "/student/jobs?tab=applications",
    };
  }
  if (key.includes("verif")) {
    return {
      group: "Verification",
      icon: ShieldCheck,
      subMeta: "Verification · Academic & Resume Gate",
      actionLabel: "Open Profile",
      actionTo: "/student/profile",
    };
  }
  if (key.includes("drive") || key.includes("job") || key.includes("elig")) {
    return {
      group: "Drives",
      icon: Briefcase,
      subMeta: "Drive · Campus Recruitment",
      actionLabel: "View Drives",
      actionTo: "/student/jobs?tab=eligible",
    };
  }
  if (key.includes("offer")) {
    return {
      group: "Drives",
      icon: Award,
      subMeta: "Offer · Placement Cell",
      actionLabel: "View Offers",
      actionTo: "/student/jobs?tab=offers",
    };
  }
  if (key.includes("broadcast") || key.includes("announce")) {
    return {
      group: "Broadcasts",
      icon: Megaphone,
      subMeta: "Broadcast · RNSIT Placement Cell",
      actionLabel: null,
      actionTo: null,
    };
  }
  return {
    group: "Broadcasts",
    icon: Bell,
    subMeta: `${category || "Notice"} · RNSIT Placement Cell`,
    actionLabel: null,
    actionTo: null,
  };
}

export default function StudentDashboard() {
  const navigate = useNavigate();
  const { data: cachedStudent } = getStoredUser();
  const studentId = cachedStudent && cachedStudent.Student_ID;

  const [student, setStudent] = useState(cachedStudent);
  const [readiness, setReadiness] = useState(null);
  const [eligList, setEligList] = useState([]);
  const [applications, setApplications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [notifTab, setNotifTab] = useState("All");
  const [markingAll, setMarkingAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError("");
    setLoadFailed(false);
    try {
      const [profRes, readyRes, eligRes, appRes, offRes, intRes, notifRes] = await Promise.all([
        api.getStudentProfile(studentId),
        api.getStudentReadiness(studentId),
        api.getStudentEligibility(studentId),
        api.getStudentApplications(studentId),
        api.getOffers(),
        api.getInterviews(),
        api.getNotifications(),
      ]);
      if (profRes.data) {
        setStudent(profRes.data);
        updateStoredUser("student", profRes.data);
      }
      setReadiness(readyRes.data || null);
      setEligList(eligRes.data || []);
      setApplications(appRes.data || []);
      setOffers(offRes.data || []);
      setInterviews(intRes.data || []);
      setNotifications((notifRes.data && notifRes.data.notifications) || []);
    } catch (err) {
      setLoadFailed(true);
      setError(err.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.Is_Read);
    if (unread.length === 0) return;
    setMarkingAll(true);
    try {
      await Promise.allSettled(unread.map((n) => api.markNotificationRead(n.Notification_ID)));
      setNotifications((prev) => prev.map((n) => ({ ...n, Is_Read: true })));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleMarkOneRead = async (id) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.Notification_ID === id ? { ...n, Is_Read: true } : n))
      );
    } catch {
      // ignore transient error
    }
  };

  const activeDrives = eligList.filter((d) => d.Drive_Status !== "Closed");
  const eligibleDrivesCount = activeDrives.filter((d) => d.Is_Eligible === true).length;
  const approvedOffersCount =
    applications.filter((a) => a.Status === "Selected").length +
    offers.filter((o) => o.Status === "Approved").length;
  const eligibilityPct =
    activeDrives.length > 0 ? Math.round((eligibleDrivesCount / activeDrives.length) * 100) : 0;

  const score = readiness ? readiness.score : 0;
  const placementLabel =
    student && student.Highest_Offer_Tier && student.Highest_Offer_Tier !== "None"
      ? formatTierLabel(student.Highest_Offer_Tier, true)
      : "Unplaced";

  const unreadCount = notifications.filter((n) => !n.Is_Read).length;

  const notifTabs = useMemo(() => {
    const counts = { Interviews: 0, Verification: 0, Drives: 0, Broadcasts: 0 };
    for (const n of notifications) {
      const grp = getCategoryMeta(n.Category).group;
      counts[grp] = (counts[grp] || 0) + 1;
    }
    const ordered = [
      { id: "All", label: "All", count: notifications.length },
      { id: "Interviews", label: "Interviews", count: counts.Interviews },
      { id: "Verification", label: "Verification", count: counts.Verification },
      { id: "Drives", label: "Drives", count: counts.Drives },
      { id: "Broadcasts", label: "Broadcasts", count: counts.Broadcasts },
    ];
    return ordered.filter((t) => t.id === "All" || t.count > 0 || t.id === notifTab);
  }, [notifications, notifTab]);

  const filteredNotifications = useMemo(() => {
    if (notifTab === "All") return notifications;
    return notifications.filter((n) => getCategoryMeta(n.Category).group === notifTab);
  }, [notifications, notifTab]);

  const kpiCards = [
    {
      label: "Active Drives",
      value: loading || loadFailed ? "-" : activeDrives.length,
      meta: "View all",
      icon: Briefcase,
      to: "/student/jobs",
    },
    {
      label: "Eligible Drives",
      value: loading || loadFailed ? "-" : eligibleDrivesCount,
      meta: activeDrives.length > 0 && !loadFailed ? `${eligibilityPct}% match` : "View eligible",
      icon: Sparkles,
      to: "/student/jobs?tab=eligible",
    },
    {
      label: "Applications",
      value: loading || loadFailed ? "-" : applications.length,
      meta: "Track status",
      icon: ClipboardCheck,
      to: "/student/jobs?tab=applications",
    },
    {
      label: "Approved Offers",
      value: loading || loadFailed ? "-" : approvedOffersCount,
      meta: "View offers",
      icon: Award,
      to: "/student/jobs?tab=offers",
    },
  ];

  return (
    <Layout hideHeader requiredRole="student">
      {/* Clean Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif-display text-[36px] font-medium tracking-[-0.015em] leading-[1.15] text-[var(--text-primary)]">
          Placement Overview
        </h1>
        <button
          type="button"
          onClick={() => navigate("/student/jobs?tab=eligible")}
          className="inst-btn-primary shrink-0"
        >
          Explore Eligible Drives
          <ArrowRight className="w-[18px] h-[18px]" strokeWidth={1.75} />
        </button>
      </div>

      {/* Actionable Error Banner */}
      {error && (
        <div className="px-5 py-3.5 rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)] text-[15px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadDashboard}
              className="inst-btn-secondary py-1.5 px-4 text-[14.5px]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1.5 rounded-full hover:opacity-75"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Band 1: Compact 4-Column Horizontal KPI Strip */}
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
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                  <span className="text-[15px] font-medium text-[var(--text-secondary)] truncate">
                    {card.label}
                  </span>
                </div>
                <ArrowUpRight
                  className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0 transition-colors"
                  strokeWidth={1.75}
                />
              </div>

              <div className="mt-4 flex items-baseline justify-between gap-3 w-full">
                <span className="font-serif-display text-[40px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                  {card.value}
                </span>
                <span className="text-[14.5px] font-medium text-[var(--text-muted)] group-hover:text-[var(--brand-terracotta)] transition-colors whitespace-nowrap">
                  {card.meta}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Band 2: 12-Col Main Workspace: Notifications (7 cols, height-locked on lg+) + Student Record & Interview Slots (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Cols: Reference-Style Notifications Panel */}
        <div className="lg:col-span-7 relative min-h-[420px]">
          <section className="lg:absolute lg:inset-0 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] flex flex-col overflow-hidden">
            <div className="px-6 pt-6 pb-4 border-b border-[var(--border-default)] shrink-0">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif-display text-[24px] font-medium leading-[1.2] text-[var(--text-primary)]">
                Notifications
              </h2>
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={unreadCount === 0 || markingAll}
                title="Mark all as read"
                aria-label="Mark all notifications as read"
                className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 flex items-center justify-center transition-colors"
              >
                <CheckCheck className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Segmented Filter Bar with live count pills */}
            <div className="mt-4 overflow-x-auto">
              <div className="bg-[var(--bg-elevated)] p-1 rounded-xl inline-flex items-center gap-1 border border-[var(--border-default)]">
                {notifTabs.map((t) => {
                  const active = notifTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setNotifTab(t.id)}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-[14px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className="font-mono-data text-[12.5px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

            <div className="relative flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto pr-1.5 pb-4 divide-y divide-[var(--border-default)]">
            {loading ? (
              <div className="p-6">
                <TableSkeleton rows={4} cols={3} />
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="px-6 py-12 text-center text-[15px] text-[var(--text-muted)]">
                No notifications in this category.
              </div>
            ) : (
              filteredNotifications.slice(0, 8).map((n) => {
                const meta = getCategoryMeta(n.Category);
                const CatIcon = meta.icon;
                return (
                  <div
                    key={n.Notification_ID}
                    className="px-6 py-5 flex items-start gap-4 hover:bg-[var(--bg-elevated)]/35 transition-colors"
                  >
                    {/* Left Circular Category Icon Badge */}
                    <div className="w-10 h-10 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center shrink-0 mt-0.5">
                      <CatIcon className="w-[18px] h-[18px] text-[var(--text-secondary)]" strokeWidth={1.75} />
                    </div>

                    <div className="min-w-0 flex-1">
                      {/* Top Meta Row */}
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="text-[15.5px] font-medium text-[var(--text-primary)] leading-snug">
                          {n.Title}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 pt-0.5">
                          {!n.Is_Read && (
                            <button
                              type="button"
                              onClick={() => handleMarkOneRead(n.Notification_ID)}
                              title="Mark as read"
                              aria-label="Mark notification as read"
                              className="w-2.5 h-2.5 rounded-full bg-[var(--brand-terracotta)] hover:opacity-75 transition-opacity"
                            />
                          )}
                          <span className="font-mono-data text-[13.5px] text-[var(--text-muted)] whitespace-nowrap">
                            {formatAlertDate(n.Created_At)}
                          </span>
                        </div>
                      </div>

                      {/* Sub-meta Line */}
                      <div className="text-[13.5px] text-[var(--text-muted)] mt-0.5">
                        {meta.subMeta}
                      </div>

                      {/* Inset Message Box */}
                      {n.Message && (
                        <div className="mt-2.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl px-4 py-3 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
                          {n.Message}
                        </div>
                      )}

                      {/* Quick Action Row */}
                      {meta.actionLabel && meta.actionTo && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(meta.actionTo)}
                            className="px-3 py-1.5 text-[13.5px] font-medium rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                          >
                            {meta.actionLabel}
                            <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                          </button>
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
                className="pointer-events-none hidden lg:block absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[var(--bg-surface)] to-transparent"
              />
            </div>
          </section>
        </div>

        {/* Right 5 Cols: Stacked Student Record + Interview Slots */}
        <div className="lg:col-span-5 space-y-6">
          {/* Student Profile & Academic Record Tile */}
          <section className="bento-profile p-6 border border-[var(--border-strong)] rounded-[20px]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <UserAvatar
                  kind="student"
                  id={student && student.Student_ID}
                  name={student && student.Name}
                  hasPhoto={Boolean(student && student.has_photo)}
                  photoVersion={(student && student.photo_updated_at) || ""}
                  size="md"
                  className="border-[var(--border-strong)]"
                />
                <div className="min-w-0">
                  <h2 className="font-serif-display text-[26px] font-medium leading-[1.15] text-[var(--text-primary)] truncate">
                    {student ? student.Name : "Student Record"}
                  </h2>
                  <div className="font-mono-data text-[14.5px] text-[var(--text-muted)] mt-1">
                    {student && student.USN ? student.USN : "USN Pending"}
                  </div>
                </div>
              </div>
              <span
                className={`badge-base px-3 py-1 text-[14px] shrink-0 ${
                  placementLabel !== "Unplaced" ? tierBadgeClass(placementLabel) : "badge-neutral"
                }`}
              >
                {placementLabel}
              </span>
            </div>

            <div className="mt-5 pt-5 border-t border-[var(--border-default)] space-y-4">
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Email
                </div>
                <div
                  title={student ? student.Email : undefined}
                  className="text-[15px] text-[var(--text-primary)] truncate mt-0.5"
                >
                  {student ? student.Email : "-"}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <div className="text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Branch
                  </div>
                  <div className="text-[16px] font-medium text-[var(--text-primary)] mt-1">
                    {student ? student.Dept : "-"}
                  </div>
                </div>
                <div>
                  <div className="text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Batch
                  </div>
                  <div className="font-mono-data text-[16px] font-medium text-[var(--text-primary)] mt-1">
                    {student && student.Batch_Year ? student.Batch_Year : "-"}
                  </div>
                </div>
                <div>
                  <div className="text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    CGPA
                  </div>
                  <div className="font-mono-data text-[17px] font-medium text-[var(--text-primary)] mt-1">
                    {student && student.CGPA != null ? Number(student.CGPA).toFixed(2) : "-"}
                  </div>
                </div>
                <div>
                  <div className="text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Backlogs
                  </div>
                  <div className="font-mono-data text-[17px] font-medium text-[var(--text-primary)] mt-1">
                    {student ? student.Active_Backlogs ?? 0 : "-"}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-[var(--border-default)] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14.5px] font-medium text-[var(--text-secondary)]">
                  Profile Readiness{" "}
                  <span className="font-mono-data text-[var(--text-primary)] ml-1">
                    {loading || loadFailed ? "-" : `${score}%`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/student/profile")}
                  className="text-[14.5px] font-medium text-[var(--brand-terracotta)] hover:underline inline-flex items-center gap-1"
                >
                  Edit Profile
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <div className="w-full h-[6px] rounded-full bg-[var(--track-bg)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--brand-terracotta)] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                />
              </div>
            </div>
          </section>

          {/* Interview Slots Tile */}
          <section className="bg-[var(--bg-surface)] rounded-[20px] p-6 border border-[var(--border-default)]">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-default)]">
              <h2 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                Interview Slots
              </h2>
              <button
                type="button"
                onClick={() => navigate("/student/jobs?tab=applications")}
                className="text-[14.5px] font-medium text-[var(--brand-terracotta)] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Applications <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="pt-5">
              {loading ? (
                <TableSkeleton rows={2} cols={2} />
              ) : interviews.length === 0 ? (
                <div className="py-4 text-center flex flex-col items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center">
                    <Calendar className="w-5 h-5 text-[var(--text-muted)]" strokeWidth={1.6} />
                  </div>
                  <div className="font-serif-display text-[21px] font-medium text-[var(--text-primary)]">
                    No interviews scheduled
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/student/jobs?tab=applications")}
                    className="inst-btn-secondary py-2 px-4 text-[14.5px]"
                  >
                    View Applications
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {interviews.map((sl) => {
                    const fmt = formatSlotTime(sl.Start_Time, sl.End_Time);
                    return (
                      <div
                        key={sl.Slot_ID}
                        className="bg-[var(--bg-elevated)] rounded-2xl p-4 border border-[var(--border-default)] space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-serif-display text-[21px] font-medium leading-tight text-[var(--text-primary)] truncate">
                              {sl.Company_Name}
                            </div>
                            <div className="text-[14.5px] text-[var(--text-secondary)] truncate mt-0.5">
                              {sl.Role}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                            <span className="badge-base badge-neutral text-[13.5px]">
                              {sl.Round_Type}
                            </span>
                            {(sl.Application_Status === "Selected" || sl.Application_Status === "Rejected") && (
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap"
                                style={
                                  sl.Application_Status === "Selected"
                                    ? {
                                        backgroundColor: "var(--verified-bg)",
                                        borderColor: "var(--verified-border)",
                                        color: "var(--verified-text)",
                                      }
                                    : {
                                        backgroundColor: "var(--rejected-bg)",
                                        borderColor: "var(--rejected-border)",
                                        color: "var(--rejected-text)",
                                      }
                                }
                              >
                                <span
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      sl.Application_Status === "Selected"
                                        ? "var(--dot-sage)"
                                        : "var(--dot-rose)",
                                  }}
                                />
                                {sl.Application_Status}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="pt-2.5 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-data text-[14.5px] text-[var(--text-primary)]">
                            {fmt.datePart} &middot; {fmt.timePart}
                          </span>
                          <span className="font-mono-data text-[14px] text-[var(--text-muted)]">
                            {sl.Panel_Name}
                          </span>
                        </div>
                        {sl.Location_Or_Link && (
                          <div
                            className="text-[14px] text-[var(--text-muted)] truncate"
                            title={sl.Location_Or_Link}
                          >
                            {sl.Location_Or_Link}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Persistent Rejected Status Summary (only when any exist) */}
          {(() => {
            const rejectedItems = [
              ...offers
                .filter((o) => o.Status === "Rejected")
                .map((o) => ({
                  key: `off-${o.Offer_ID}`,
                  company: o.Company_Name,
                  role: o.Role,
                  kind: "Direct Offer",
                  reviewedAt: o.Reviewed_At,
                  remarks: o.Admin_Remarks,
                  to: "/student/jobs?tab=offers",
                })),
              ...applications
                .filter((a) => a.Status === "Rejected")
                .map((a) => ({
                  key: `app-${a.App_ID}`,
                  company: a.Company_Name,
                  role: a.Role,
                  kind: "Application",
                  reviewedAt: a.Reviewed_At,
                  remarks: a.Notes,
                  to: "/student/jobs?tab=applications",
                })),
            ].sort(
              (a, b) =>
                (new Date(b.reviewedAt || 0).getTime() || 0) -
                (new Date(a.reviewedAt || 0).getTime() || 0)
            );
            if (rejectedItems.length === 0) return null;
            return (
              <section className="bg-[var(--bg-surface)] rounded-[20px] p-6 border border-[var(--border-default)]">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-default)]">
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif-display text-[22px] font-medium leading-[1.2] text-[var(--text-primary)]">
                      Rejected Decisions
                    </h2>
                    <span className="font-mono-data text-[13.5px] px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                      {rejectedItems.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/student/jobs?tab=offers")}
                    className="text-[14.5px] font-medium text-[var(--brand-terracotta)] hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    Offers <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
                <div className="pt-4 space-y-3">
                  {rejectedItems.slice(0, 4).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => navigate(item.to)}
                      className="w-full text-left bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl p-3.5 transition-colors space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[14.5px] font-medium text-[var(--text-primary)] truncate">
                            {item.company} - {item.role}
                          </div>
                          <div className="text-[13.5px] text-[var(--text-muted)]">
                            {item.kind}
                            {item.reviewedAt ? ` · ${formatAlertDate(item.reviewedAt)}` : ""}
                          </div>
                        </div>
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border whitespace-nowrap shrink-0"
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
                          Rejected
                        </span>
                      </div>
                      {item.remarks && (
                        <div className="border-l-2 border-l-[#C96868] bg-[var(--bg-surface)]/70 px-3 py-1.5 rounded-r-lg text-[13.5px] text-[var(--text-secondary)]">
                          {item.remarks}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            );
          })()}
        </div>
      </div>
    </Layout>
  );
}
