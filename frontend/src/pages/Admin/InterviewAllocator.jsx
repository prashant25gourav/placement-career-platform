import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarClock, CheckCircle2, Trash2 } from "lucide-react";
import Layout from "../../components/Layout";
import ConfirmModal from "../../components/ConfirmModal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api from "../../api";

function buildPanelNames(count) {
  const n = Math.max(1, Math.min(10, Number(count) || 1));
  return Array.from({ length: n }, (_, i) => `Panel ${String.fromCharCode(65 + i)}`);
}

function formatTimeRange(startIso, endIso) {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime())) return `${startIso} - ${endIso}`;
  const t1 = s.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  const t2 = Number.isNaN(e.getTime())
    ? ""
    : e.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${t1} - ${t2}`;
}

export default function InterviewAllocator() {
  const [drives, setDrives] = useState([]);
  const [slots, setSlots] = useState([]);
  const [filterDriveId, setFilterDriveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [allocating, setAllocating] = useState(false);
  const [banner, setBanner] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [form, setForm] = useState({
    internship_id: "",
    round_type: "Technical",
    date: tomorrow,
    start_time: "09:30",
    end_time: "17:00",
    slot_duration_minutes: "30",
    panel_count: "2",
    location_or_link: "RNSIT Placement Cell",
    include_applied: false,
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [drRes, slRes] = await Promise.all([api.getInternships(), api.getInterviews()]);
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
    try {
      const payload = {
        internship_id: Number(form.internship_id),
        round_type: form.round_type,
        start_time: `${form.date}T${form.start_time}`,
        end_time: form.end_time || null,
        slot_duration_minutes: Number(form.slot_duration_minutes),
        panels: buildPanelNames(form.panel_count),
        location_or_link: form.location_or_link,
        include_statuses: form.include_applied ? ["Interview", "Applied"] : ["Interview"],
      };
      const res = await api.allocateInterviews(payload);
      const d = res.data || {};
      const overflow = d.unallocated_overflow || [];
      if (overflow.length > 0) {
        const names = overflow.map((o) => o.usn || o.student_name || "Unassigned candidate").join(", ");
        setBanner({
          type: "warning",
          message: `Allocated ${d.allocated_count || 0} slot(s). ${overflow.length} candidate(s) could not fit before ${form.end_time} (${names}). Extend end time, add panels, or shorten slot duration.`,
        });
      } else {
        setBanner({
          type: "success",
          message: `Allocated ${d.allocated_count || 0} ${d.round_type} slot(s) across ${(d.panels || []).join(", ")}. Skipped already scheduled: ${d.skipped_already_scheduled || 0}.`,
        });
      }
      await loadData();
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
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filteredSlots = useMemo(
    () =>
      filterDriveId
        ? slots.filter((s) => String(s.Internship_ID) === String(filterDriveId))
        : slots,
    [slots, filterDriveId]
  );

  // Group by Panel Name for timeline clarity
  const groupedByPanel = useMemo(() => {
    const map = {};
    for (const sl of filteredSlots) {
      const key = sl.Panel_Name || "Panel A";
      if (!map[key]) map[key] = [];
      map[key].push(sl);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredSlots]);

  return (
    <Layout
      title="Interview Slot Allocator"
      subtitle="Deterministic round-robin scheduler preventing panel and student time overlaps"
      requiredRole="admin"
    >
      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[14px] flex items-start gap-2 ${
            banner.type === "error"
              ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
              : banner.type === "warning"
              ? "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]"
              : "border-[var(--verified-border)] bg-[var(--verified-bg)] text-[var(--verified-text)]"
          }`}
        >
          {banner.type === "error" || banner.type === "warning" ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Allocator Form */}
        <section className="lg:col-span-4 inst-card p-5 h-fit">
          <div className="flex items-center gap-2 mb-1">
            <CalendarClock className="w-4 h-4 text-[var(--brand-terracotta)]" strokeWidth={1.75} />
            <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">Auto-Allocate Slots</h2>
          </div>
          <p className="text-[13px] text-[var(--text-muted)] mb-4">
            Candidates are ordered by Match Score DESC, CGPA DESC, Student ID ASC and distributed round-robin across panels.
          </p>

          <form onSubmit={handleAllocate} className="space-y-3">
            <div>
              <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Drive</label>
              <select
                required
                value={form.internship_id}
                onChange={(e) => setForm({ ...form, internship_id: e.target.value })}
                className="inst-input"
              >
                {drives.map((d) => (
                  <option key={d.Internship_ID} value={d.Internship_ID}>
                    {d.Company_Name} — {d.Role}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Round</label>
                <select
                  value={form.round_type}
                  onChange={(e) => setForm({ ...form, round_type: e.target.value })}
                  className="inst-input"
                >
                  <option value="Assessment">Assessment</option>
                  <option value="Technical">Technical</option>
                  <option value="HR">HR</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">End Ref.</label>
                <input
                  type="time"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Duration (mins)</label>
                <input
                  type="number"
                  min="10"
                  max="180"
                  required
                  value={form.slot_duration_minutes}
                  onChange={(e) => setForm({ ...form, slot_duration_minutes: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Panels</label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  required
                  value={form.panel_count}
                  onChange={(e) => setForm({ ...form, panel_count: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Venue / Meet Link</label>
              <input
                type="text"
                value={form.location_or_link}
                onChange={(e) => setForm({ ...form, location_or_link: e.target.value })}
                className="inst-input"
              />
            </div>

            <label className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={form.include_applied}
                onChange={(e) => setForm({ ...form, include_applied: e.target.checked })}
                className="w-4 h-4 accent-[var(--brand-terracotta)]"
              />
              Also include un-shortlisted &quot;Applied&quot; candidates
            </label>

            <button type="submit" disabled={allocating} className="inst-btn-primary w-full py-2.5">
              {allocating ? "Allocating..." : "Run Slot Allocator"}
            </button>
          </form>
        </section>

        {/* Panel Timeline Viewer */}
        <section className="lg:col-span-8 inst-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
                Scheduled Panel Timeline ({filteredSlots.length})
              </h2>
            </div>
            <select
              value={filterDriveId}
              onChange={(e) => setFilterDriveId(e.target.value)}
              className="inst-input w-full sm:w-auto max-w-full py-1.5 text-[13px]"
            >
              <option value="">All Drives</option>
              {drives.map((d) => (
                <option key={d.Internship_ID} value={d.Internship_ID}>
                  {d.Company_Name} — {d.Role}
                </option>
              ))}
            </select>
          </div>

          <div className="p-5 space-y-5">
            {loading ? (
              <CardSkeleton count={3} />
            ) : groupedByPanel.length === 0 ? (
              <div className="py-10 text-center text-[14px] text-[var(--text-muted)]">
                No interview slots scheduled yet. Select a drive and run the allocator.
              </div>
            ) : (
              groupedByPanel.map(([panelName, panelSlots]) => (
                <div key={panelName} className="border border-[var(--border-default)] rounded-[6px] overflow-hidden">
                  <div className="px-4 py-2 bg-[var(--bg-elevated)] border-b border-[var(--border-default)] flex items-center justify-between">
                    <span className="font-mono-data text-[13px] font-semibold text-[var(--brand-terracotta)]">
                      {panelName}
                    </span>
                    <span className="font-mono-data text-[13px] text-[var(--text-muted)] tracking-[0.03em]">
                      {panelSlots.length} slot(s)
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-default)]">
                    {panelSlots.map((sl) => (
                      <div key={sl.Slot_ID} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[14px]">
                        <div className="flex flex-wrap items-center gap-4 min-w-0">
                          <div className="sm:w-[130px] shrink-0">
                            <div className="font-mono-data text-[13px] font-semibold text-[var(--text-primary)]">
                              {formatTimeRange(sl.Start_Time, sl.End_Time)}
                            </div>
                            <div className="font-mono-data text-[13px] text-[var(--text-muted)] tracking-[0.03em]">
                              {String(sl.Start_Time).slice(0, 10)}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--text-primary)]">
                              {sl.Student_Name}{" "}
                              <span className="font-mono-data text-[13px] text-[var(--text-muted)]">({sl.USN})</span>
                            </div>
                            <div className="text-[13px] text-[var(--text-secondary)]">
                              {sl.Company_Name} — {sl.Role} &middot; {sl.Round_Type}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[13px] text-[var(--text-muted)] hidden sm:inline tracking-[0.03em]">
                            {sl.Location_Or_Link}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(sl)}
                            className="inst-btn-danger py-1 px-2 text-[13px] tracking-[0.03em]"
                            title="Delete slot"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    ))}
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
            ? `Remove the scheduled ${deleteTarget.Round_Type} slot for ${deleteTarget.Student_Name} (${deleteTarget.USN}) on ${deleteTarget.Panel_Name}?`
            : ""
        }
        confirmLabel="Remove Slot"
        busy={deleting}
      />
    </Layout>
  );
}
