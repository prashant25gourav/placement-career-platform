import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  Layers,
  Mail,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import StudentSummaryModal from "../../components/StudentSummaryModal";
import UserAvatar from "../../components/UserAvatar";
import { CardSkeleton } from "../../components/TableSkeleton";
import api from "../../api";
import {
  ALLOWED_BRANCHES,
  formatTierLabel,
  isPlacedTier,
  isPremierTier,
} from "../../constants/branches";

function parseSkills(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean);
  }
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function OfferTierPill({ tier }) {
  const label = formatTierLabel(tier, true);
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
  const isPlaced = isPlacedTier(tier);
  return (
    <span title={formatTierLabel(tier)} className="status-pill text-[13.5px]">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: isPlaced ? "var(--dot-sage)" : "var(--text-muted)" }}
      />
      <span>{label}</span>
    </span>
  );
}

const CLEAN_FILTERS = {
  search: "",
  branch: "ALL",
  batch_year: "",
  min_cgpa: "",
  max_backlogs: "",
  tier: "all",
};

export default function StudentDirectory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTier = searchParams.get("filter") === "placed" ? "placed" : "all";
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sortBy, setSortBy] = useState("cgpa_desc"); // cgpa_desc | cgpa_asc | usn_asc | name_asc
  const [filters, setFilters] = useState(() => ({ ...CLEAN_FILTERS, tier: initialTier }));
  const [selectedStudent, setSelectedStudent] = useState(null);

  const reqIdRef = useRef(0);

  const loadStudents = async (activeFilters = filters) => {
    const currentReqId = ++reqIdRef.current;
    setLoading(true);
    setError("");
    try {
      const res = await api.getStudents(activeFilters);
      if (currentReqId !== reqIdRef.current) return;
      setStudents(res.data || []);
    } catch (err) {
      if (currentReqId !== reqIdRef.current) return;
      setError(err.message || "Failed to load student directory.");
    } finally {
      if (currentReqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const startTier = searchParams.get("filter") === "placed" ? "placed" : "all";
    const startFilters = { ...CLEAN_FILTERS, tier: startTier };
    setFilters(startFilters);
    loadStudents(startFilters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleApplyFilters = (e) => {
    e.preventDefault();
    loadStudents(filters);
  };

  const handleReset = () => {
    setFilters(CLEAN_FILTERS);
    if (searchParams.get("filter")) {
      setSearchParams({});
    } else {
      loadStudents(CLEAN_FILTERS);
    }
  };

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.branch !== "ALL" ||
    Boolean(filters.batch_year) ||
    Boolean(filters.min_cgpa) ||
    filters.max_backlogs !== "" ||
    filters.tier !== "all";

  const stats = useMemo(() => {
    let placed = 0;
    let unplaced = 0;
    let cgpaSum = 0;
    let cgpaCount = 0;
    for (const s of students) {
      const t = s.Highest_Offer_Tier;
      if (t && t !== "None") placed += 1;
      else unplaced += 1;
      if (s.CGPA != null && Number.isFinite(Number(s.CGPA))) {
        cgpaSum += Number(s.CGPA);
        cgpaCount += 1;
      }
    }
    return {
      total: students.length,
      placed,
      unplaced,
      avgCgpa: cgpaCount > 0 ? (cgpaSum / cgpaCount).toFixed(2) : "0.00",
    };
  }, [students]);

  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      if (sortBy === "cgpa_asc") {
        return Number(a.CGPA || 0) - Number(b.CGPA || 0);
      }
      if (sortBy === "usn_asc") {
        return String(a.USN || "").localeCompare(String(b.USN || ""));
      }
      if (sortBy === "name_asc") {
        return String(a.Name || "").localeCompare(String(b.Name || ""));
      }
      return Number(b.CGPA || 0) - Number(a.CGPA || 0);
    });
  }, [students, sortBy]);

  return (
    <Layout
      title="Talent Directory"
      requiredRole="admin"
      headerActions={
        <span className="inline-flex items-center font-mono-data text-[14px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-4 py-2 whitespace-nowrap">
          {students.length} {students.length === 1 ? "Student" : "Students"}
        </span>
      }
    >
      {/* Calm Error Banner */}
      {error && (
        <div className="px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 border-l-[var(--dot-rose)] text-[14.5px] text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadStudents(filters)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Compact 4-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Users className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Total Students</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : stats.total}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <CheckCircle2 className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Placed</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : stats.placed}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Clock className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Unplaced</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : stats.unplaced}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <GraduationCap className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Avg CGPA</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : stats.avgCgpa}
          </div>
        </div>
      </div>

      {/* Compact Sentence-Case Filter & Sort Bar */}
      <form
        onSubmit={handleApplyFilters}
        className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-3 space-y-2.5"
      >
        {/* Top Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search name, USN, email, skill..."
              className="inst-input py-2 pl-10 pr-3.5 text-[14.5px] rounded-xl"
            />
          </div>

          <select
            aria-label="Filter by branch"
            value={filters.branch}
            onChange={(e) => setFilters({ ...filters, branch: e.target.value })}
            className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
          >
            <option value="ALL">All Branches</option>
            {ALLOWED_BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by offer tier"
            value={filters.tier}
            onChange={(e) => setFilters({ ...filters, tier: e.target.value })}
            className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
          >
            <option value="all">All Tiers</option>
            <option value="placed">Placed (All Tiers)</option>
            <option value="TIER_1">Tier 1 (Premier Offer)</option>
            <option value="TIER_2">Tier 2 (Standard Offer)</option>
            <option value="TIER_3">Tier 3 (Entry Offer)</option>
            <option value="unplaced">Unplaced</option>
          </select>

          <select
            aria-label="Sort students"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
          >
            <option value="cgpa_desc">CGPA: High → Low</option>
            <option value="cgpa_asc">CGPA: Low → High</option>
            <option value="usn_asc">USN: A → Z</option>
            <option value="name_asc">Name: A → Z</option>
          </select>
        </div>

        {/* Inline Numeric Filters + Actions Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[var(--border-default)]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-[13.5px] text-[var(--text-muted)] normal-case tracking-normal">
              <span>Batch</span>
              <input
                type="number"
                value={filters.batch_year}
                onChange={(e) => setFilters({ ...filters, batch_year: e.target.value })}
                placeholder="2026"
                className="inst-input w-24 py-1.5 px-3 text-[14px] font-mono-data rounded-xl"
              />
            </label>

            <label className="inline-flex items-center gap-2 text-[13.5px] text-[var(--text-muted)] normal-case tracking-normal">
              <span>Min CGPA</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={filters.min_cgpa}
                onChange={(e) => setFilters({ ...filters, min_cgpa: e.target.value })}
                placeholder="7.5"
                className="inst-input w-24 py-1.5 px-3 text-[14px] font-mono-data rounded-xl"
              />
            </label>

            <label className="inline-flex items-center gap-2 text-[13.5px] text-[var(--text-muted)] normal-case tracking-normal">
              <span>Max Backlogs</span>
              <input
                type="number"
                min="0"
                value={filters.max_backlogs}
                onChange={(e) => setFilters({ ...filters, max_backlogs: e.target.value })}
                placeholder="0"
                className="inst-input w-24 py-1.5 px-3 text-[14px] font-mono-data rounded-xl"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className={`px-4 py-1.5 rounded-full text-[14px] font-medium border transition-colors ${
                hasActiveFilters
                  ? "bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                  : "bg-transparent border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              }`}
            >
              Reset
            </button>
            <button
              type="submit"
              className="inst-btn-primary py-1.5 px-4 text-[14px]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
              Apply
            </button>
          </div>
        </div>
      </form>

      {/* Scannable Student Cards (Contained Desktop Scroll) */}
      <div className="lg:max-h-[60vh] lg:overflow-y-auto overscroll-y-contain pr-2 space-y-3">
        {loading ? (
          <CardSkeleton count={5} />
        ) : sortedStudents.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center space-y-3">
            <div className="text-[14.5px] text-[var(--text-muted)]">
              No students match the current filters
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="inst-btn-secondary py-1.5 px-4 text-[14px]"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          sortedStudents.map((s) => {
            const skills = parseSkills(s.Skills);
            const visibleSkills = skills.slice(0, 5);
            const overflowCount = skills.length - 5;

            return (
              <article
                key={s.Student_ID}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedStudent(s)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedStudent(s);
                  }
                }}
                aria-label={`View placement summary for ${s.Name}`}
                className="group cursor-pointer bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/40 rounded-[20px] px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-terracotta)]"
              >
                {/* Left Block */}
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <UserAvatar
                    kind="student"
                    id={s.Student_ID}
                    name={s.Name}
                    hasPhoto={Boolean(s.has_photo)}
                    photoVersion={s.photo_updated_at || ""}
                    size="row"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-serif-display text-[21px] font-medium leading-[1.25] text-[var(--text-primary)]">
                        {s.Name}
                      </h3>
                      <span className="font-mono-data text-[13.5px] bg-[var(--bg-elevated)] border border-[var(--border-default)] px-2.5 py-0.5 rounded-full text-[var(--text-secondary)]">
                        {s.USN || "-"}
                      </span>
                      <OfferTierPill tier={s.Highest_Offer_Tier} />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-medium text-[var(--text-primary)]">{s.Dept}</span>
                        {s.Batch_Year && (
                          <>
                            <span className="text-[var(--text-muted)]">·</span>
                            <span className="font-mono-data">{s.Batch_Year}</span>
                          </>
                        )}
                      </span>

                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="truncate max-w-[260px]" title={s.Email}>
                          {s.Email}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <GraduationCap className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data font-medium text-[var(--text-primary)]">
                          {s.CGPA != null ? Number(s.CGPA).toFixed(2) : "-"}
                        </span>
                        <span className="text-[var(--text-muted)]">CGPA</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data font-medium text-[var(--text-primary)]">
                          {s.Active_Backlogs ?? 0}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          {Number(s.Active_Backlogs ?? 0) === 1 ? "Backlog" : "Backlogs"}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Block: Skills Preview + Hover Cue */}
                <div className="flex items-center justify-between lg:justify-end gap-3 lg:max-w-[380px] shrink-0">
                  <div className="flex flex-wrap lg:justify-end items-center gap-1.5 min-w-0">
                    {visibleSkills.length > 0 ? (
                      <>
                        {visibleSkills.map((skill, idx) => (
                          <span
                            key={`${skill}-${idx}`}
                            className="px-2.5 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] text-[var(--text-secondary)]"
                          >
                            {skill}
                          </span>
                        ))}
                        {overflowCount > 0 && (
                          <span
                            className="px-2 py-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-data text-[12.5px] text-[var(--text-muted)]"
                            title={skills.slice(5).join(", ")}
                          >
                            +{overflowCount}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[13.5px] text-[var(--text-muted)]">No skills listed</span>
                    )}
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="w-4 h-4 shrink-0 text-[var(--text-muted)] opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)] transition-all"
                    strokeWidth={1.75}
                  />
                </div>
              </article>
            );
          })
        )}
      </div>

      <StudentSummaryModal
        open={Boolean(selectedStudent)}
        studentId={selectedStudent ? selectedStudent.Student_ID : null}
        previewStudent={selectedStudent}
        onClose={() => setSelectedStudent(null)}
      />
    </Layout>
  );
}
