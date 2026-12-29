import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  Clock,
  MapPin,
  Play,
  Search,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import ConfirmModal from "../../components/ConfirmModal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api from "../../api";

function parsePanelMembers(rawInput, companyName) {
  const seen = new Set();
  const unique = [];
  for (const raw of String(rawInput || "").split(",")) {
    const trimmed = raw.trim().slice(0, 50);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(trimmed);
    }
  }
  if (unique.length > 0) return unique.slice(0, 10);
  const fallback = companyName ? `${companyName} HR`.slice(0, 50) : "Interviewer 1";
  return [fallback];
}

function formatPanelLabel(rawPanelName, companyName) {
  const panel = String(rawPanelName || "").trim();
  const genericMatch = /^panel\s+([a-z])$/i.exec(panel);
  if (genericMatch) {
    const idx = genericMatch[1].toUpperCase().charCodeAt(0) - 64;
    return companyName ? `${companyName} · Interviewer ${idx}` : `Interviewer ${idx}`;
  }
  if (!panel) {
    return companyName ? `${companyName} · Interviewer 1` : "Interviewer 1";
  }
  return panel;
}

function formatTimeRange(startIso, endIso) {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime())) return `${startIso} – ${endIso}`;
  const t1 = s.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  const t2 = Number.isNaN(e.getTime())
    ? ""
    : e.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return t2 ? `${t1} – ${t2}` : t1;
}

function formatDisplayDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function getSlotCreatedTs(sl) {
  if (sl && sl.Created_At) {
    const t = new Date(sl.Created_At).getTime();
    if (!Number.isNaN(t)) return t;
  }
  return 0;
}

function compareSlotsNewest(a, b) {
  const ta = getSlotCreatedTs(a);
  const tb = getSlotCreatedTs(b);
  if (tb !== ta) return tb - ta;
  return Number(b.Slot_ID || 0) - Number(a.Slot_ID || 0);
}

function compareSlotsUpcoming(a, b) {
  const ta = new Date(a.Start_Time || 0).getTime() || 0;
  const tb = new Date(b.Start_Time || 0).getTime() || 0;
  if (ta !== tb) return ta - tb;
  return Number(a.Slot_ID || 0) - Number(b.Slot_ID || 0);
}

const LABEL_CLS =
  "block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal";

export default function InterviewAllocator() {
  const [drives, setDrives] = useState([]);
  const [slots, setSlots] = useState([]);
  const [filterDriveId, setFilterDriveId] = useState("");
  const [sortMode, setSortMode] = useState("latest_allotment"); // latest_allotment | upcoming | latest_drive
  const [latestBatchIds, setLatestBatchIds] = useState(() => new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [allocating, setAllocating] = useState(false);
  const [banner, setBanner] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState(() => ({
    internship_id: "",
    round_type: "Technical",
    date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    start_time: "09:30",
    end_time: "17:00",
    slot_duration_minutes: "30",
    panel_members: "",
    location_or_link: "RNSIT Placement Cell",
    include_applied: false,
  }));

  const loadData = async (force = false) => {
    setLoading(true);
    try {
      const opts = force ? { force: true } : {};
      const [drRes, slRes] = await Promise.all([api.getInternships(opts), api.getInterviews({}, opts)]);
      const dList = drRes.data || [];
      setDrives(dList);
      setSlots(slRes.data || []);
      if (!form.internship_id && dList.length > 0) {
        setForm((prev) => ({ ...prev, internship_id: String(dList[0].Internship_ID) }));
      }
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAllocate = async (e) => {
    e.preventDefault();
    if (!form.internship_id) return;
    setAllocating(true);
    setBanner(null);

    const selectedDrive = drives.find(
      (d) => String(d.Internship_ID) === String(form.internship_id)
    );
    const companyName = selectedDrive ? selectedDrive.Company_Name : "";
    const driveLabel = selectedDrive
      ? `${selectedDrive.Company_Name} - ${selectedDrive.Role}`
      : "selected drive";
    const panelList = parsePanelMembers(form.panel_members, companyName);

    try {
      const payload = {
        internship_id: Number(form.internship_id),
        round_type: form.round_type,
        start_time: `${form.date}T${form.start_time}`,
        end_time: form.end_time || null,
        slot_duration_minutes: Number(form.slot_duration_minutes),
        panels: panelList,
        location_or_link: form.location_or_link,
        include_statuses: form.include_applied ? ["Interview", "Applied"] : ["Interview"],
      };
      const res = await api.allocateInterviews(payload);
      const d = res.data || {};
      const allocatedCount = Number(d.allocated_count || 0);
      const eligibleFound = Number(d.eligible_candidates_found ?? allocatedCount);
      const skippedCount = Number(d.skipped_already_scheduled || 0);
      const conflictCount = Number(d.skipped_time_conflict || 0);
      const overflow = d.unallocated_overflow || [];
      const roundName = d.round_type || form.round_type;
      const slotWord = allocatedCount === 1 ? "slot" : "slots";
      const usedPanels = Array.from(
        new Set(
          (d.slots || [])
            .map((s) => formatPanelLabel(s.panel_name, companyName))
            .filter(Boolean)
        )
      );

      if (allocatedCount > 0) {
        setLatestBatchIds(new Set((d.slots || []).map((s) => s.slot_id).filter(Boolean)));
      }

      if (overflow.length > 0) {
        const names = overflow
          .map((o) => o.usn || o.student_name || "Unassigned candidate")
          .join(", ");
        const conflictNote =
          conflictCount > 0 ? ` (${conflictCount} had a time conflict)` : "";
        setBanner({
          type: "warning",
          message: `Scheduled ${allocatedCount} ${roundName} ${slotWord} for ${driveLabel}. ${overflow.length} candidate${overflow.length === 1 ? "" : "s"} could not fit before ${form.end_time}${conflictNote} (${names}).`,
        });
      } else if (allocatedCount === 0) {
        let zeroMsg;
        if (eligibleFound === 0) {
          zeroMsg = form.include_applied
            ? `No Shortlisted or Applied candidates found for ${driveLabel}. Verify that students have applied to this drive.`
            : `No unscheduled Shortlisted candidates found for ${driveLabel}. Shortlist candidates in Applications or tick "Include un-shortlisted Applied candidates".`;
        } else if (skippedCount > 0 && conflictCount > 0) {
          zeroMsg = `All ${eligibleFound} eligible candidate(s) for ${driveLabel} are either already scheduled (${skippedCount}) or hit a time conflict (${conflictCount}) in this window.`;
        } else if (skippedCount > 0) {
          zeroMsg = `All ${skippedCount} eligible candidate(s) for ${driveLabel} already have a ${roundName} slot scheduled.`;
        } else if (conflictCount > 0) {
          zeroMsg = `All ${conflictCount} eligible candidate(s) for ${driveLabel} had a panel or student time conflict in this window.`;
        } else {
          zeroMsg = `No eligible unscheduled candidates available for ${driveLabel}.`;
        }
        setBanner({ type: "warning", message: zeroMsg });
      } else {
        const panelPart = usedPanels.length > 0 ? ` · ${usedPanels.join(", ")}` : "";
        const skippedPart = skippedCount > 0 ? ` · ${skippedCount} already scheduled` : "";
        setBanner({
          type: "success",
          message: `Scheduled ${allocatedCount} ${roundName} ${slotWord} for ${driveLabel}${panelPart}${skippedPart}`,
        });
      }
      await loadData(true);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setAllocating(false);
    }
  };

  const handleDeleteSlotConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      await api.deleteInterviewSlot(deleteTarget.Slot_ID);
      setBanner({ type: "success", message: "Interview slot removed from schedule." });
      setDeleteTarget(null);
      await loadData(true);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const interviewersCount = useMemo(
    () =>
      new Set(slots.map((s) => `${s.Internship_ID || "0"}::${s.Panel_Name || "Panel A"}`)).size,
    [slots]
  );

  const drivesCoveredCount = useMemo(
    () => new Set(slots.map((s) => s.Internship_ID).filter(Boolean)).size,
    [slots]
  );

  const candidatesScheduledCount = useMemo(
    () => new Set(slots.map((s) => s.Student_ID || s.USN).filter(Boolean)).size,
    [slots]
  );

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slots.filter((s) => {
      if (filterDriveId && String(s.Internship_ID) !== String(filterDriveId)) return false;
      if (q) {
        const displayPanel = formatPanelLabel(s.Panel_Name, s.Company_Name);
        const hay = `${s.Student_Name || ""} ${s.USN || ""} ${s.Panel_Name || ""} ${displayPanel} ${s.Company_Name || ""} ${s.Role || ""} ${s.Round_Type || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [slots, filterDriveId, searchQuery]);

  // Group strictly by Drive + Interviewer (or Drive when sorting Latest Drive First)
  const groupedSchedule = useMemo(() => {
    const map = new Map();
    for (const sl of filteredSlots) {
      const rawPanel = sl.Panel_Name || "Panel A";
      const key =
        sortMode === "latest_drive"
          ? `drive::${sl.Internship_ID || "0"}`
          : `${sl.Internship_ID || "0"}::${rawPanel}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          panelLabel:
            sortMode === "latest_drive"
              ? `${sl.Company_Name || "Drive"}`
              : formatPanelLabel(rawPanel, sl.Company_Name),
          driveLabel:
            sortMode === "latest_drive"
              ? sl.Role || ""
              : `${sl.Company_Name || "Drive"} - ${sl.Role || ""}`.replace(/ - $/, ""),
          companyName: sl.Company_Name || "",
          slots: [],
          newestTs: 0,
          newestSlotId: 0,
          earliestStartTs: Infinity,
        });
      }
      const g = map.get(key);
      g.slots.push(sl);
      const cTs = getSlotCreatedTs(sl);
      const sId = Number(sl.Slot_ID || 0);
      if (cTs > g.newestTs || (cTs === g.newestTs && sId > g.newestSlotId)) {
        g.newestTs = cTs;
        g.newestSlotId = sId;
      }
      const stTs = new Date(sl.Start_Time || 0).getTime() || Infinity;
      if (stTs < g.earliestStartTs) g.earliestStartTs = stTs;
    }

    const groups = Array.from(map.values());
    for (const g of groups) {
      g.slots.sort(sortMode === "upcoming" ? compareSlotsUpcoming : compareSlotsNewest);
    }

    return groups.sort((a, b) => {
      if (sortMode === "upcoming") {
        if (a.earliestStartTs !== b.earliestStartTs) return a.earliestStartTs - b.earliestStartTs;
        return a.companyName.localeCompare(b.companyName);
      }
      if (b.newestTs !== a.newestTs) return b.newestTs - a.newestTs;
      if (b.newestSlotId !== a.newestSlotId) return b.newestSlotId - a.newestSlotId;
      return a.companyName.localeCompare(b.companyName);
    });
  }, [filteredSlots, sortMode]);

  const bannerAccent =
    banner?.type === "error"
      ? "var(--dot-rose)"
      : banner?.type === "warning"
        ? "var(--dot-ochre)"
        : "var(--dot-sage)";

  return (
    <Layout title="Interview Slots" requiredRole="admin">
      {/* Uniform 4-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <CalendarCheck className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Scheduled Slots</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : slots.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Users className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Interviewers</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : interviewersCount}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Briefcase className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Drives Covered</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : drivesCoveredCount}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <UserCheck className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Candidates Scheduled</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : candidatesScheduledCount}
          </div>
        </div>
      </div>

      {/* Calm Feedback Banner */}
      {banner && (
        <div
          className="px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 text-[14.5px] text-[var(--text-primary)] flex items-center justify-between gap-3"
          style={{ borderLeftColor: bannerAccent }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {banner.type === "error" || banner.type === "warning" ? (
              <AlertCircle
                className="w-4 h-4 shrink-0"
                style={{ color: bannerAccent }}
                strokeWidth={1.75}
              />
            ) : (
              <CheckCircle2
                className="w-4 h-4 shrink-0"
                style={{ color: bannerAccent }}
                strokeWidth={1.75}
              />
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

      {/* Balanced 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Columns: Allocate Slots Form */}
        <section className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6">
          <div className="flex items-center gap-2 mb-5">
            <CalendarPlus className="w-5 h-5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Allocate Slots
            </h2>
          </div>

          <form onSubmit={handleAllocate} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Drive</label>
              <select
                required
                value={form.internship_id}
                onChange={(e) => setForm({ ...form, internship_id: e.target.value })}
                className="inst-input bg-[var(--bg-elevated)]"
              >
                {drives.map((d) => (
                  <option key={d.Internship_ID} value={d.Internship_ID}>
                    {d.Company_Name} - {d.Role}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className={LABEL_CLS}>Round</label>
                <select
                  value={form.round_type}
                  onChange={(e) => setForm({ ...form, round_type: e.target.value })}
                  className="inst-input bg-[var(--bg-elevated)]"
                >
                  <option value="Assessment">Assessment</option>
                  <option value="Technical">Technical</option>
                  <option value="HR">HR</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Date</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="inst-input font-mono-data bg-[var(--bg-elevated)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className={LABEL_CLS}>Start Time</label>
                <input
                  type="time"
                  required
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  className="inst-input font-mono-data bg-[var(--bg-elevated)]"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>End Time</label>
                <input
                  type="time"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  className="inst-input font-mono-data bg-[var(--bg-elevated)]"
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Panel Members / Interviewers</label>
              <input
                type="text"
                value={form.panel_members}
                onChange={(e) => setForm({ ...form, panel_members: e.target.value })}
                placeholder="e.g., Ananya Rao (HR), Vikram Nair (Tech)"
                className="inst-input bg-[var(--bg-elevated)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className={LABEL_CLS}>Duration (mins)</label>
                <input
                  type="number"
                  min="10"
                  max="180"
                  required
                  value={form.slot_duration_minutes}
                  onChange={(e) => setForm({ ...form, slot_duration_minutes: e.target.value })}
                  className="inst-input font-mono-data bg-[var(--bg-elevated)]"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Venue / Meet Link</label>
                <input
                  type="text"
                  value={form.location_or_link}
                  onChange={(e) => setForm({ ...form, location_or_link: e.target.value })}
                  className="inst-input bg-[var(--bg-elevated)]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-[14px] text-[var(--text-secondary)] cursor-pointer normal-case tracking-normal pt-1">
              <input
                type="checkbox"
                checked={form.include_applied}
                onChange={(e) => setForm({ ...form, include_applied: e.target.checked })}
                className="w-4 h-4 rounded accent-[var(--brand-terracotta)]"
              />
              <span>Include un-shortlisted Applied candidates</span>
            </label>

            <div className="pt-2">
              <button
                type="submit"
                disabled={allocating}
                className="inst-btn-primary w-full py-2.5 text-[14.5px]"
              >
                <Play className="w-4 h-4" strokeWidth={1.75} />
                {allocating ? "Allocating..." : "Run Slot Allocator"}
              </button>
            </div>
          </form>
        </section>

        {/* Right 7 Columns: Interview Schedule */}
        <section className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
                Interview Schedule
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
                {filteredSlots.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <select
                aria-label="Sort schedule"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
                className="inst-input w-full sm:w-auto py-1.5 pl-3.5 pr-8 text-[14px] rounded-xl"
              >
                <option value="latest_allotment">Latest Allotment</option>
                <option value="upcoming">Upcoming Schedule</option>
                <option value="latest_drive">Latest Drive First</option>
              </select>

              <select
                aria-label="Filter schedule by drive"
                value={filterDriveId}
                onChange={(e) => setFilterDriveId(e.target.value)}
                className="inst-input w-full sm:w-auto max-w-[210px] py-1.5 pl-3.5 pr-8 text-[14px] rounded-xl"
              >
                <option value="">All Drives</option>
                {drives.map((d) => (
                  <option key={d.Internship_ID} value={d.Internship_ID}>
                    {d.Company_Name} - {d.Role}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:w-[200px]">
                <Search
                  className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student, interviewer..."
                  className="inst-input py-1.5 pl-9 pr-3 text-[14px] rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="lg:max-h-[60vh] lg:overflow-y-auto overscroll-y-contain pr-1.5 space-y-4">
            {loading ? (
              <CardSkeleton count={3} />
            ) : groupedSchedule.length === 0 ? (
              <div className="py-12 px-6 text-center text-[14.5px] text-[var(--text-muted)] bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] rounded-2xl">
                No interview slots scheduled yet
              </div>
            ) : (
              groupedSchedule.map((group) => (
                <div
                  key={group.key}
                  className="bg-[var(--bg-elevated)]/50 border border-[var(--border-default)] rounded-2xl overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-3 py-0.5 text-[13.5px] font-medium text-[var(--text-primary)] whitespace-nowrap">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full shrink-0 bg-[var(--brand-terracotta)]"
                        />
                        <span>{group.panelLabel}</span>
                      </span>
                      <span className="text-[13.5px] text-[var(--text-muted)] truncate">
                        {group.driveLabel}
                      </span>
                    </div>
                    <span className="font-mono-data text-[13.5px] text-[var(--text-muted)] whitespace-nowrap">
                      {group.slots.length} {group.slots.length === 1 ? "slot" : "slots"}
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--border-default)]">
                    {group.slots.map((sl) => {
                      const venue = sl.Location_Or_Link || "";
                      const isUrl = /^https?:\/\//i.test(venue.trim());
                      return (
                        <div
                          key={sl.Slot_ID}
                          className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
                            {/* Time & Date */}
                            <div className="shrink-0 min-w-[132px]">
                              <div className="inline-flex items-center gap-1.5 font-mono-data text-[14px] font-medium text-[var(--text-primary)] whitespace-nowrap">
                                <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                <span>{formatTimeRange(sl.Start_Time, sl.End_Time)}</span>
                              </div>
                              <div className="font-mono-data text-[13.5px] text-[var(--text-muted)] mt-0.5">
                                {formatDisplayDate(sl.Start_Time)}
                              </div>
                            </div>

                            {/* Candidate & Drive */}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[15px] font-medium text-[var(--text-primary)]">
                                  {sl.Student_Name}
                                </span>
                                {sl.USN && (
                                  <span className="font-mono-data text-[12.5px] px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                                    {sl.USN}
                                  </span>
                                )}
                                {sl.Round_Type && (
                                  <span className="text-[12.5px] px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                                    {sl.Round_Type}
                                  </span>
                                )}
                                {latestBatchIds.has(sl.Slot_ID) && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--super-dream-bg)] border-[var(--super-dream-border)] text-[var(--super-dream-text)]">
                                    Latest
                                  </span>
                                )}
                                {(sl.Application_Status === "Selected" || sl.Application_Status === "Rejected") && (
                                  <span
                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[12.5px] font-medium border"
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
                              <div className="text-[14px] text-[var(--text-secondary)] mt-0.5 truncate">
                                {sortMode === "latest_drive"
                                  ? `${formatPanelLabel(sl.Panel_Name, sl.Company_Name)} · ${sl.Role}`
                                  : `${sl.Company_Name} · ${sl.Role}`}
                              </div>
                            </div>
                          </div>

                          {/* Venue & Delete */}
                          <div className="flex items-center gap-3 shrink-0">
                            {venue &&
                              (isUrl ? (
                                <a
                                  href={venue.trim()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] max-w-[160px] truncate"
                                  title={venue}
                                >
                                  <Video className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                  <span className="truncate">Meet Link</span>
                                </a>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)] max-w-[170px] truncate"
                                  title={venue}
                                >
                                  <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                                  <span className="truncate">{venue}</span>
                                </span>
                              ))}

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(sl)}
                              title="Remove slot"
                              aria-label="Remove slot"
                              className="w-8 h-8 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--dot-rose)]/50 text-[var(--text-muted)] hover:text-[var(--dot-rose)] flex items-center justify-center transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteSlotConfirm}
        title="Remove Interview Slot"
        message={
          deleteTarget
            ? `Remove the scheduled ${deleteTarget.Round_Type} slot for ${deleteTarget.Student_Name} (${deleteTarget.USN}) with ${formatPanelLabel(deleteTarget.Panel_Name, deleteTarget.Company_Name)}?`
            : ""
        }
        confirmLabel="Remove Slot"
        busy={deleting}
      />
    </Layout>
  );
}
