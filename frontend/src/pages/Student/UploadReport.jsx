import React, { useState } from "react";
import { AlertCircle, CheckCircle2, FileText, Upload } from "lucide-react";
import Layout from "../../components/Layout";
import api, { getStoredUser } from "../../api";

export default function UploadReport() {
  const { data: student } = getStoredUser();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBanner(null);
    if (!student || !student.Student_ID) {
      setBanner({ type: "error", message: "Sign in as a student before submitting a report." });
      return;
    }
    if (!file) {
      setBanner({ type: "error", message: "Select a PDF, DOC, or DOCX report file." });
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("student_id", student.Student_ID);
      if (title.trim()) fd.append("title", title.trim());
      if (notes.trim()) fd.append("description", notes.trim());

      const res = await api.uploadReport(fd);
      setTitle("");
      setNotes("");
      setFile(null);
      setBanner({
        type: "success",
        message: `Completion report submitted (Report #${(res.data && res.data.report_id) || "—"}).`,
      });
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Report upload failed." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout
      title="Internship Reports"
      subtitle="Submit completion reports and evaluation documentation for faculty review"
      requiredRole="student"
    >
      <div className="max-w-[680px]">
        {banner && (
          <div
            className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-start gap-2 ${
              banner.type === "error"
                ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
            }`}
          >
            {banner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            )}
            <span>{banner.message}</span>
          </div>
        )}

        <div className="inst-card p-6">
          <h2 className="text-[15px] font-semibold text-[#111827] mb-1">
            Submit Completion Report
          </h2>
          <p className="text-[13px] text-[#64748B] mb-5">
            Accepted formats: PDF, DOC, or DOCX (maximum size 10 MB). Stored securely for coordinator verification.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11.5px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                Report Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Backend Engineering Internship Final Report"
                className="inst-input"
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                Summary of Deliverables
              </label>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key modules implemented, technologies used, and outcomes."
                className="inst-input resize-y"
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                Report Document
              </label>
              <div className="border border-dashed border-[#C5CED8] rounded-[6px] bg-[#F6F7F9] p-5">
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  required
                  onChange={(e) => setFile(e.target.files[0] || null)}
                  className="inst-input text-[12.5px] bg-white"
                />
                {file && (
                  <div className="mt-2.5 flex items-center gap-2 text-[12.5px] text-[#1B365D]">
                    <FileText className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span className="font-medium truncate">{file.name}</span>
                    <span className="font-mono-data text-[#64748B] shrink-0">
                      ({(file.size / 1024 / 1024).toFixed(2)} MB)
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2">
              <button type="submit" disabled={submitting} className="inst-btn-primary">
                <Upload className="w-4 h-4" strokeWidth={1.75} />
                {submitting ? "Uploading..." : "Submit Report"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
