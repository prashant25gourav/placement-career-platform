import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Globe,
  Megaphone,
  Search,
  Send,
  Users,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";
import { ALLOWED_BRANCHES } from "../../constants/branches";

function isAllBranches(raw) {
  const val = String(raw || "").trim().toUpperCase();
  return !val || val === "ALL" || val === "ALL BRANCHES";
}

function formatAudienceLabel(raw) {
  return isAllBranches(raw) ? "All Branches" : String(raw).trim();
}

function formatDisplayDate(val) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const LABEL_CLS =
  "block text-[13.5px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal";

export default function Broadcasts() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetBranch, setTargetBranch] = useState("ALL");
  const [sending, setSending] = useState(false);
  const [banner, setBanner] = useState(null);
  const [recent, setRecent] = useState([]);
  const [filterBranch, setFilterBranch] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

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
      await api.sendBroadcast({
        title: title.trim(),
        message: message.trim(),
        target_branch: targetBranch,
      });
      setTitle("");
      setMessage("");
      setTargetBranch("ALL");
      setBanner({
        type: "success",
        message: "Broadcast published and logged to the audit stream.",
      });
      await loadRecent();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSending(false);
    }
  };

  const allBranchesCount = useMemo(
    () => recent.filter((b) => isAllBranches(b.Target_Branch)).length,
    [recent]
  );

  const targetedCount = recent.length - allBranchesCount;

  const branchOptions = useMemo(
    () =>
      Array.from(
        new Set(
          recent
            .filter((b) => !isAllBranches(b.Target_Branch))
            .map((b) => String(b.Target_Branch).trim())
        )
      ).sort((a, b) => a.localeCompare(b)),
    [recent]
  );

  const filteredRecent = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recent.filter((b) => {
      if (filterBranch !== "all") {
        if (filterBranch === "__ALL_BRANCHES__") {
          if (!isAllBranches(b.Target_Branch)) return false;
        } else if (String(b.Target_Branch || "").trim() !== filterBranch) {
          return false;
        }
      }
      if (q) {
        const hay = `${b.Title || ""} ${b.Message || ""} ${formatAudienceLabel(b.Target_Branch)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recent, filterBranch, searchQuery]);

  const isComposeReady = Boolean(title.trim() && message.trim());
  const targetLabel = targetBranch === "ALL" ? "All Branches" : targetBranch;

  return (
    <Layout
      title="Broadcasts"
      requiredRole="admin"
      headerActions={
        <span className="inline-flex items-center gap-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-4 py-2 text-[13.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
          <Bell className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
          Live Student Alerts
        </span>
      }
    >
      {/* Compact 3-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Megaphone className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Total Broadcasts</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {recent.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Globe className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>All Branches</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {allBranchesCount}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Users className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Branch-Targeted</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {targetedCount}
          </div>
        </div>
      </div>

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

      {/* Balanced 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Columns: Compose Form */}
        <section className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6">
          <div className="flex items-center gap-2 mb-5">
            <Megaphone className="w-5 h-5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Compose Announcement
            </h2>
          </div>

          <form onSubmit={handleSend} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Audience</label>
              <select
                value={targetBranch}
                onChange={(e) => setTargetBranch(e.target.value)}
                className="inst-input bg-[var(--bg-elevated)]"
              >
                <option value="ALL">All Branches</option>
                {ALLOWED_BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Title</label>
              <input
                type="text"
                required
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Pre-Placement Talk Schedule — Friday"
                className="inst-input bg-[var(--bg-elevated)]"
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Message</label>
              <textarea
                rows={5}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Venue, time, dress code, or required documents"
                className="inst-input bg-[var(--bg-elevated)] resize-y"
              />
            </div>

            <div className="mt-6 pt-5 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2 text-[13.5px] text-[var(--text-secondary)]">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0 transition-colors"
                  style={{
                    backgroundColor: isComposeReady ? "var(--dot-sage)" : "var(--text-muted)",
                  }}
                />
                <span>Target: {targetLabel}</span>
              </div>

              <button
                type="submit"
                disabled={sending}
                className="inst-btn-primary px-6 py-2.5 text-[14.5px]"
              >
                <Send className="w-4 h-4" strokeWidth={1.75} />
                {sending ? "Publishing..." : "Publish"}
              </button>
            </div>
          </form>
        </section>

        {/* Right 7 Columns: Recent Broadcasts */}
        <section className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
                Recent Broadcasts
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                {filteredRecent.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <select
                aria-label="Filter broadcasts by branch"
                value={filterBranch}
                onChange={(e) => setFilterBranch(e.target.value)}
                className="inst-input w-full sm:w-auto py-1.5 pl-3.5 pr-8 text-[13.5px] rounded-xl"
              >
                <option value="all">All Branches</option>
                {allBranchesCount > 0 && (
                  <option value="__ALL_BRANCHES__">Campus-Wide Only</option>
                )}
                {branchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:w-[210px]">
                <Search
                  className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title or message..."
                  className="inst-input py-1.5 pl-9 pr-3 text-[13.5px] rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="lg:max-h-[58vh] lg:overflow-y-auto overscroll-y-contain pr-1.5 space-y-3">
            {filteredRecent.length === 0 ? (
              <div className="py-12 px-6 text-center text-[14.5px] text-[var(--text-muted)] bg-[var(--bg-elevated)]/40 border border-[var(--border-default)] rounded-2xl">
                {recent.length === 0
                  ? "No announcements published yet"
                  : "No broadcasts match the current filter"}
              </div>
            ) : (
              filteredRecent.map((b) => {
                const isAll = isAllBranches(b.Target_Branch);
                return (
                  <article
                    key={b.Notification_ID}
                    className="bg-[var(--bg-elevated)]/50 border border-[var(--border-default)] rounded-2xl p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-3 py-0.5 text-[12.5px] font-medium text-[var(--text-primary)]">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: isAll ? "var(--dot-sage)" : "var(--brand-terracotta)",
                          }}
                        />
                        <span>{formatAudienceLabel(b.Target_Branch)}</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5 font-mono-data text-[12.5px] text-[var(--text-muted)]">
                        <Calendar className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>{formatDisplayDate(b.Created_At)}</span>
                      </span>
                    </div>

                    <h3 className="font-serif-display text-[19px] font-medium leading-[1.25] text-[var(--text-primary)]">
                      {b.Title}
                    </h3>

                    <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
                      {b.Message}
                    </p>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>
    </Layout>
  );
}
