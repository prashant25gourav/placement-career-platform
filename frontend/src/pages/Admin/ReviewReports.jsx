import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Download,
  FileCheck2,
  FileText,
  Search,
  Users,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import { CardSkeleton } from "../../components/TableSkeleton";
import api from "../../api";

function getInitials(name) {
  if (!name) return "ST";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function extractFilename(filePath, reportId = null) {
  if (!filePath) return reportId ? `report_${reportId}.pdf` : "document";
  const raw = String(filePath).trim();
  if (/^mongodb:\/\//i.test(raw)) {
    return reportId ? `report_${reportId}.pdf` : "report.pdf";
  }
  const cleaned = raw.replace(/\\/g, "/");
  const parts = cleaned.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : cleaned;
}

function extractExtension(filename) {
  const idx = String(filename || "").lastIndexOf(".");
  if (idx === -1) return "FILE";
  return filename.slice(idx + 1).toUpperCase() || "FILE";
}

function formatDisplayDate(val) {
  if (!val) return "-";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function ReviewReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState("all"); // all | pdf | doc
  const [sortBy, setSortBy] = useState("newest"); // newest | oldest | student_asc

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listReports();
      setReports(res.data || []);
    } catch (err) {
      setError(err.message || "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleDownload = (r) => {
    setError("");
    const cleanName = extractFilename(r.File_Path, r.Report_ID);
    api
      .downloadReportFile(r.Report_ID, cleanName)
      .catch((err) => setError(err.message || "Download failed."));
  };

  const uniqueStudentsCount = useMemo(
    () => new Set(reports.map((r) => r.Student_ID || r.USN).filter(Boolean)).size,
    [reports]
  );

  const pdfCount = useMemo(
    () =>
      reports.filter((r) => extractExtension(extractFilename(r.File_Path, r.Report_ID)) === "PDF")
        .length,
    [reports]
  );

  const hasFilters = Boolean(searchQuery.trim()) || formatFilter !== "all";

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports
      .filter((r) => {
        const filename = extractFilename(r.File_Path, r.Report_ID);
        const ext = extractExtension(filename);
        if (formatFilter === "pdf" && ext !== "PDF") return false;
        if (formatFilter === "doc" && ext !== "DOC" && ext !== "DOCX") return false;
        if (q) {
          const title = r.Title || r.title || "";
          const hay = `${r.Student_Name || ""} ${r.USN || ""} ${title} ${filename}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "oldest") {
          const ta = new Date(a.Submission_Date || 0).getTime();
          const tb = new Date(b.Submission_Date || 0).getTime();
          if (ta !== tb) return ta - tb;
          return Number(a.Report_ID || 0) - Number(b.Report_ID || 0);
        }
        if (sortBy === "student_asc") {
          return String(a.Student_Name || "").localeCompare(String(b.Student_Name || ""));
        }
        const ta = new Date(a.Submission_Date || 0).getTime();
        const tb = new Date(b.Submission_Date || 0).getTime();
        if (tb !== ta) return tb - ta;
        return Number(b.Report_ID || 0) - Number(a.Report_ID || 0);
      });
  }, [reports, searchQuery, formatFilter, sortBy]);

  return (
    <Layout
      title="Internship Reports"
      requiredRole="admin"
      headerActions={
        <span className="inline-flex items-center font-mono-data text-[14px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full px-4 py-2 whitespace-nowrap">
          {reports.length} {reports.length === 1 ? "Report" : "Reports"}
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
              onClick={loadReports}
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

      {/* Compact 3-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <FileText className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Total Reports</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : reports.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Users className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Unique Students</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : uniqueStudentsCount}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <FileCheck2 className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>PDF Documents</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : pdfCount}
          </div>
        </div>
      </div>

      {/* Unified Search, Format Filter & Sort Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-2.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student, USN, title, or filename..."
            className="inst-input py-2 pl-10 pr-3.5 text-[14.5px] rounded-xl"
          />
        </div>

        <select
          aria-label="Filter by format"
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="all">All Formats</option>
          <option value="pdf">PDF</option>
          <option value="doc">DOC / DOCX</option>
        </select>

        <select
          aria-label="Sort reports"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="student_asc">Student: A → Z</option>
        </select>
      </div>

      {/* Scannable Report Cards (Contained Desktop Scroll) */}
      <div className="lg:max-h-[60vh] lg:overflow-y-auto overscroll-y-contain pr-2 space-y-3">
        {loading ? (
          <CardSkeleton count={4} />
        ) : filteredReports.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center space-y-3">
            <div className="text-[14.5px] text-[var(--text-muted)]">
              {reports.length === 0
                ? "No internship reports submitted yet"
                : "No reports match the current filters"}
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setFormatFilter("all");
                }}
                className="inst-btn-secondary py-1.5 px-4 text-[14px]"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          filteredReports.map((r) => {
            const filename = extractFilename(r.File_Path, r.Report_ID);
            const ext = extractExtension(filename);
            const reportTitle = r.Title || r.title || "";
            const summary = r.Summary || r.Description || r.summary || "";
            const heading = reportTitle || r.Student_Name || "Unknown Student";

            return (
              <article
                key={r.Report_ID}
                className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors"
              >
                {/* Left Block */}
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[16px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                    {getInitials(r.Student_Name)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-serif-display text-[21px] font-medium leading-[1.25] text-[var(--text-primary)]">
                        {heading}
                      </h3>
                      {r.USN && (
                        <span className="font-mono-data text-[13.5px] bg-[var(--bg-elevated)] border border-[var(--border-default)] px-2.5 py-0.5 rounded-full text-[var(--text-secondary)]">
                          {r.USN}
                        </span>
                      )}
                      <span className="font-mono-data text-[12.5px] uppercase tracking-[0.03em] px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)]">
                        {ext}
                      </span>
                    </div>

                    {(reportTitle || summary) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[14.5px] text-[var(--text-secondary)]">
                        {reportTitle && <span>{r.Student_Name || "Unknown Student"}</span>}
                        {reportTitle && summary && (
                          <span className="text-[var(--text-muted)]">·</span>
                        )}
                        {summary && (
                          <span className="truncate max-w-[440px]" title={summary}>
                            {summary}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span
                          className="font-mono-data text-[13.5px] text-[var(--text-primary)] truncate max-w-[300px]"
                          title={filename}
                        >
                          {filename}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data text-[13.5px]">
                          {formatDisplayDate(r.Submission_Date)}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Block */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(r)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[14px] font-medium text-[var(--text-primary)] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    Download
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </Layout>
  );
}
