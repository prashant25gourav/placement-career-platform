import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Download, X } from "lucide-react";
import Layout from "../../components/Layout";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";

export default function ReviewReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
    api
      .downloadReportFile(r.Report_ID, `report_${r.Report_ID}.pdf`)
      .catch((err) => setError(err.message || "Download failed."));
  };

  return (
    <Layout
      title="Review Internship Reports"
      subtitle="Audit and download student-submitted completion reports"
      requiredRole="admin"
    >
      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)] text-[14px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadReports}
              className="inst-btn-secondary py-1.5 px-3 text-[14px]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[var(--danger-text)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : reports.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">No internship reports submitted yet.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                  <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Report ID</th>
                  <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Student</th>
                  <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Stored Path</th>
                  <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Submitted On</th>
                  <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {reports.map((r) => (
                  <tr key={r.Report_ID} className="hover:bg-[var(--bg-elevated)]">
                    <td className="px-4 py-3 font-mono-data text-[13px] text-[var(--text-muted)]">
                      {r.Report_ID}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">{r.Student_Name || "Unknown student"}</div>
                      <div className="font-mono-data text-[13px] text-[var(--text-muted)]">{r.USN || "—"}</div>
                    </td>
                    <td title={r.File_Path} className="px-4 py-3 font-mono-data text-[13px] text-[var(--text-secondary)] max-w-[280px] truncate">
                      {r.File_Path}
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[13px] text-[var(--text-muted)] whitespace-nowrap">
                      {r.Submission_Date ? String(r.Submission_Date).slice(0, 10) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownload(r)}
                        className="inst-btn-secondary py-1.5 px-3 text-[14px]"
                      >
                        <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Layout>
  );
}
