import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarClock, CheckCircle2, Trash2 } from "lucide-react";
import Layout from "../../components/Layout";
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
        const names = overflow.map((o) => o.usn || o.student_name || `App#${o.app_id}`).join(", ");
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

  const handleDeleteSlot = async (slotId) => {
    if (!window.confirm("Remove this scheduled interview slot?")) return;
    setBanner(null);
    try {
      await api.deleteInterviewSlot(slotId);
      setBanner({ type: "success", message: `Removed slot #${slotId}.` });
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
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
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-start gap-2 ${
            banner.type === "error"
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : banner.type === "warning"
              ? "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
              : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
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
            <CalendarClock className="w-4 h-4 text-[#1B365D]" strokeWidth={1.75} />
            <h2 className="text-[15px] font-semibold text-[#111827]">Auto-Allocate Slots</h2>
          </div>
          <p className="text-[12.5px] text-[#64748B] mb-4">
            Candidates are ordered by Match Score DESC, CGPA DESC, Student ID ASC and distributed round-robin across panels.
          </p>

          <form onSubmit={handleAllocate} className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Drive</label>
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Round</label>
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Date</label>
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">End Ref.</label>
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Duration (mins)</label>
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Panels</label>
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
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Venue / Meet Link</label>
              <input
                type="text"
                value={form.location_or_link}
                onChange={(e) => setForm({ ...form, location_or_link: e.target.value })}
                className="inst-input"
              />
            </div>

            <label className="flex items-center gap-2 text-[12.5px] text-[#475569]">
              <input
                type="checkbox"
                checked={form.include_applied}
                onChange={(e) => setForm({ ...form, include_applied: e.target.checked })}
                className="w-4 h-4 accent-[#1B365D]"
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
          <div className="px-5 py-3.5 border-b border-[#DDE2E9] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Scheduled Panel Timeline ({filteredSlots.length})
              </h2>
            </div>
            <select
              value={filterDriveId}
              onChange={(e) => setFilterDriveId(e.target.value)}
              className="inst-input w-auto py-1.5 text-[12.5px]"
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
              <div className="py-8 text-center text-[13px] text-[#64748B]">Loading interview schedule...</div>
            ) : groupedByPanel.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#64748B]">
                No interview slots scheduled yet. Select a drive and run the allocator.
              </div>
            ) : (
              groupedByPanel.map(([panelName, panelSlots]) => (
                <div key={panelName} className="border border-[#DDE2E9] rounded-[6px] overflow-hidden">
                  <div className="px-4 py-2 bg-[#EEF2F6] border-b border-[#DDE2E9] flex items-center justify-between">
                    <span className="font-mono-data text-[12.5px] font-semibold text-[#1B365D]">
                      {panelName}
                    </span>
                    <span className="font-mono-data text-[11.5px] text-[#64748B]">
                      {panelSlots.length} slot(s)
                    </span>
                  </div>
                  <div className="divide-y divide-[#EEF2F6]">
                    {panelSlots.map((sl) => (
                      <div key={sl.Slot_ID} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                        <div className="flex flex-wrap items-center gap-4 min-w-0">
                          <div className="w-[130px] shrink-0">
                            <div className="font-mono-data text-[12.5px] font-semibold text-[#111827]">
                              {formatTimeRange(sl.Start_Time, sl.End_Time)}
                            </div>
                            <div className="font-mono-data text-[11px] text-[#64748B]">
                              {String(sl.Start_Time).slice(0, 10)}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-[#111827]">
                              {sl.Student_Name}{" "}
                              <span className="font-mono-data text-[12px] text-[#64748B]">({sl.USN})</span>
                            </div>
                            <div className="text-[12px] text-[#475569]">
                              {sl.Company_Name} — {sl.Role} &middot; {sl.Round_Type}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11.5px] text-[#64748B] hidden sm:inline">
                            {sl.Location_Or_Link}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteSlot(sl.Slot_ID)}
                            className="inst-btn-danger py-1 px-2 text-[11.5px]"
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
    </Layout>
  );
}
