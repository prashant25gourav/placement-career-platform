import React, { useEffect, useState } from "react";
import { AlertCircle, Download } from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";

export default function ReviewReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    api
      .listReports()
      .then((res) => setReports(res.data || []))
      .catch((err) => setError(err.message || "Failed to load reports."))
      .finally(() => setLoading(false));
  }, []);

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
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] text-[13px] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}

      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">Loading submitted reports...</div>
          ) : reports.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">No internship reports submitted yet.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Report ID</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Student</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Stored Path</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Submitted On</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {reports.map((r) => (
                  <tr key={r.Report_ID} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono-data text-[12.5px] text-[#64748B]">
                      #{r.Report_ID}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111827]">{r.Student_Name || `Student #${r.Student_ID}`}</div>
                      <div className="font-mono-data text-[12px] text-[#64748B]">{r.USN || "—"}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[12px] text-[#475569] max-w-[280px] truncate">
                      {r.File_Path}
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[12.5px] text-[#64748B] whitespace-nowrap">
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
