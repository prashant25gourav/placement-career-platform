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
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5] text-[14px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadReports}
              className="inst-btn-secondary py-1 px-2.5 text-xs"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[#FCA5A5] hover:text-[#F5F4EF]"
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
            <div className="p-8 text-center text-[14px] text-[#95938A]">No internship reports submitted yet.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Report ID</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Student</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Stored Path</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Submitted On</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E2E2B]">
                {reports.map((r) => (
                  <tr key={r.Report_ID} className="hover:bg-[#262624]">
                    <td className="px-4 py-3 font-mono-data text-xs text-[#95938A]">
                      {r.Report_ID}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#F5F4EF]">{r.Student_Name || "Unknown student"}</div>
                      <div className="font-mono-data text-[12px] text-[#95938A]">{r.USN || "—"}</div>
                    </td>
                    <td title={r.File_Path} className="px-4 py-3 font-mono-data text-[12px] text-[#B4B2A8] max-w-[280px] truncate">
                      {r.File_Path}
                    </td>
                    <td className="px-4 py-3 font-mono-data text-xs text-[#95938A] whitespace-nowrap">
                      {r.Submission_Date ? String(r.Submission_Date).slice(0, 10) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownload(r)}
                        className="inst-btn-secondary py-1 px-2.5 text-[12px]"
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
