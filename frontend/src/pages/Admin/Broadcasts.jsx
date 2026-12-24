import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Megaphone, Send } from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";

export default function Broadcasts() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetBranch, setTargetBranch] = useState("ALL");
  const [sending, setSending] = useState(false);
  const [banner, setBanner] = useState(null);
  const [recent, setRecent] = useState([]);

  const loadRecent = async () => {
    try {
      const res = await api.getNotifications();
      const list = (res.data && res.data.notifications) || [];
      setRecent(list.filter((n) => n.Category === "Broadcast"));
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    loadRecent();
  }, []);

  const handleSend = async (e) => {
    e.preventDefault();
    setSending(true);
    setBanner(null);
    try {
      const res = await api.sendBroadcast({
        title: title.trim(),
        message: message.trim(),
        target_branch: targetBranch,
      });
      setTitle("");
      setMessage("");
      setTargetBranch("ALL");
      setBanner({
        type: "success",
        message: `Broadcast published (Notification #${(res.data && res.data.notification_id) || "—"}) and logged to audit stream.`,
      });
      await loadRecent();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSending(false);
    }
  };

  return (
    <Layout
      title="Broadcast Announcements"
      subtitle="Dispatch targeted TPO announcements to all students or specific branches"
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 inst-card p-5 h-fit">
          <div className="flex items-center gap-2 mb-1">
            <Megaphone className="w-4 h-4 text-[#1B365D]" strokeWidth={1.75} />
            <h2 className="text-[15px] font-semibold text-[#111827]">Compose Announcement</h2>
          </div>
          <p className="text-[12.5px] text-[#64748B] mb-4">
            Published announcements appear immediately in targeted students&apos; notification bell and dashboard alerts.
          </p>

          <form onSubmit={handleSend} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                Target Branch
              </label>
              <select
                value={targetBranch}
                onChange={(e) => setTargetBranch(e.target.value)}
                className="inst-input"
              >
                <option value="ALL">All Branches</option>
                <option value="CSE">CSE</option>
                <option value="ISE">ISE</option>
                <option value="AIML">AIML</option>
                <option value="DS">DS</option>
                <option value="ECE">ECE</option>
                <option value="CSE-CY">CSE-CY</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                Title
              </label>
              <input
                type="text"
                required
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Pre-Placement Talk Schedule — Friday"
                className="inst-input"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                Message
              </label>
              <textarea
                rows={5}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Provide venue, time, dress code, or required documents."
                className="inst-input resize-y"
              />
            </div>

            <button type="submit" disabled={sending} className="inst-btn-primary">
              <Send className="w-4 h-4" strokeWidth={1.75} />
              {sending ? "Publishing..." : "Publish Broadcast"}
            </button>
          </form>
        </section>

        <section className="lg:col-span-6 inst-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDE2E9]">
            <h2 className="text-[15px] font-semibold text-[#111827]">
              Recent Broadcasts ({recent.length})
            </h2>
          </div>
          <div className="divide-y divide-[#EEF2F6]">
            {recent.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#64748B]">
                No broadcast announcements published yet.
              </div>
            ) : (
              recent.map((b) => (
                <div key={b.Notification_ID} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="badge-base tier-super-dream">
                      {b.Target_Branch || "ALL BRANCHES"}
                    </span>
                    <span className="font-mono-data text-[11.5px] text-[#64748B]">
                      {b.Created_At ? new Date(b.Created_At).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""}
                    </span>
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#111827]">{b.Title}</div>
                  <p className="text-[12.5px] text-[#475569] mt-0.5 leading-snug">{b.Message}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </Layout>
  );
}
