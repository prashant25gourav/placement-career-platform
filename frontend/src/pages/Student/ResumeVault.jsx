import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FilePlus2,
  FileText,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import api, { getStoredUser } from "../../api";

function statusBadge(status) {
  if (status === "Verified") return "badge-verified";
  if (status === "Rejected") return "badge-danger";
  return "badge-warning";
}

export default function ResumeVault() {
  const { data: cachedStudent } = getStoredUser();
  const studentId = cachedStudent && cachedStudent.Student_ID;

  const [student, setStudent] = useState(cachedStudent);
  const [resumes, setResumes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [generating, setGenerating] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState({
    label: "",
    set_default: true,
    resume_pdf: null,
  });
  const [uploading, setUploading] = useState(false);

  const loadData = async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const [profRes, resRes] = await Promise.all([
        api.getStudentProfile(studentId),
        api.getStudentResumes(studentId),
      ]);
      if (profRes.data) setStudent(profRes.data);
      setResumes(resRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load resumes." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadForm.resume_pdf) {
      setBanner({ type: "error", message: "Select a PDF file before uploading." });
      return;
    }
    setUploading(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("label", uploadForm.label || "Resume Version");
      fd.append("set_default", String(uploadForm.set_default));
      fd.append("resume_pdf", uploadForm.resume_pdf);
      const res = await api.uploadStudentResumeVersion(studentId, fd);
      setUploadOpen(false);
      setUploadForm({ label: "", set_default: true, resume_pdf: null });
      const skillCount = (res.data && res.data.extracted_skills && res.data.extracted_skills.length) || 0;
      setBanner({
        type: "success",
        message: `Resume uploaded (${skillCount} skills extracted) and queued for TPO verification.`,
      });
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setBanner(null);
    try {
      const res = await api.generateStandardizedResume(studentId, { set_default: true });
      setBanner({
        type: "success",
        message: `Standardized RNSIT PDF resume generated and marked Verified (${res.data.label}).`,
      });
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setGenerating(false);
    }
  };

  const handleSetDefault = async (resumeId) => {
    setBanner(null);
    try {
      await api.setDefaultResume(studentId, resumeId);
      setBanner({ type: "success", message: "Default resume updated." });
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    }
  };

  const handleDelete = async (resume) => {
    if (!window.confirm(`Delete resume version "${resume.Label}"?`)) return;
    setBanner(null);
    try {
      await api.deleteStudentResume(studentId, resume.Resume_ID);
      setBanner({ type: "success", message: `Deleted "${resume.Label}".` });
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    }
  };

  const verifiedCount = resumes.filter((r) => r.Verification_Status === "Verified").length;
  const outdatedCount = resumes.filter((r) => r.is_outdated).length;

  return (
    <Layout
      title="Resume Vault"
      subtitle="Manage labeled PDF versions, skill extraction, verification status, and academic snapshots"
      requiredRole="student"
    >
      {/* Action Header */}
      <div className="inst-card p-4 mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]">
          <div>
            <span className="text-[#95938A] mr-1.5">Total Versions</span>
            <span className="font-mono-data font-semibold text-[#F5F4EF]">{resumes.length}</span>
          </div>
          <div>
            <span className="text-[#95938A] mr-1.5">Verified</span>
            <span className="font-mono-data font-semibold text-[#86EFAC]">{verifiedCount}</span>
          </div>
          <div>
            <span className="text-[#95938A] mr-1.5">Outdated Snapshots</span>
            <span className="font-mono-data font-semibold text-[#FCD34D]">{outdatedCount}</span>
          </div>
          {student && (
            <div>
              <span className="text-[#95938A] mr-1.5">Current Verified Record</span>
              <span className="font-mono-data font-medium text-[#F5F4EF]">
                {student.CGPA != null ? Number(student.CGPA).toFixed(2) : "—"} CGPA /{" "}
                {student.Active_Backlogs ?? 0} backlogs
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inst-btn-secondary"
          >
            <FilePlus2 className="w-4 h-4" strokeWidth={1.75} />
            {generating ? "Generating PDF..." : "Generate Standardized PDF"}
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inst-btn-primary"
          >
            <Upload className="w-4 h-4" strokeWidth={1.75} />
            Upload Resume PDF
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[14px] flex items-start justify-between gap-3 ${
            banner.type === "error"
              ? "border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5]"
              : "border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.12)] text-[#86EFAC]"
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            )}
            <span>{banner.message}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss">
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Resume List */}
      {loading ? (
        <div className="inst-card p-8 text-center text-[14px] text-[#95938A]">
          Loading resume versions...
        </div>
      ) : resumes.length === 0 ? (
        <div className="inst-card p-10 text-center">
          <FileText className="w-6 h-6 text-[#95938A] mx-auto mb-2" strokeWidth={1.5} />
          <div className="text-[14px] font-medium text-[#F5F4EF]">
            No resumes stored in vault.
          </div>
          <p className="text-[14px] text-[#95938A] mt-1">
            Upload a labeled PDF for TPO verification or generate a standardized RNSIT PDF resume from your verified profile.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {resumes.map((r) => (
            <div key={r.Resume_ID} className="inst-card p-4 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 title={r.Label} className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF] truncate">
                        {r.Label}
                      </h3>
                      <span className={`badge-base ${statusBadge(r.Verification_Status)}`}>
                        {r.Verification_Status}
                      </span>
                      {r.Is_Default && (
                        <span className="badge-base tier-super-dream">Default</span>
                      )}
                      {r.is_outdated && (
                        <span className="badge-base badge-warning">Outdated Academics</span>
                      )}
                    </div>
                    <div className="font-mono-data text-xs text-[#95938A] mt-1 tracking-[0.03em]">
                      Uploaded:{" "}
                      {r.Uploaded_At
                        ? new Date(r.Uploaded_At).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : "—"}{" "}
                      &middot; Snapshot: {Number(r.Snapshot_CGPA || 0).toFixed(2)} CGPA,{" "}
                      {r.Snapshot_Backlogs ?? 0} backlogs
                    </div>
                  </div>
                </div>

                {r.is_outdated && (
                  <div className="mt-2.5 px-2.5 py-2 rounded-[6px] border border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.12)] text-[#FCD34D] text-[12px]">
                    Your verified academic record has changed since this resume was uploaded. Upload or generate an updated version.
                  </div>
                )}

                {r.Admin_Remarks && (
                  <div className="mt-2 text-xs text-[#B4B2A8]">
                    <span className="font-medium text-[#F5F4EF]">TPO Remarks:</span>{" "}
                    {r.Admin_Remarks}
                  </div>
                )}

                {/* Parsed skills */}
                <div className="mt-3">
                  <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1.5">
                    Extracted Skills ({(r.Parsed_Skills || []).length})
                  </div>
                  {r.Parsed_Skills && r.Parsed_Skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {r.Parsed_Skills.map((s) => (
                        <span key={s} className="badge-base badge-neutral">
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-[#95938A]">
                      No structured skills detected in PDF text.
                    </span>
                  )}
                </div>

                {/* Used in drives */}
                <div className="mt-3">
                  <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-1">
                    Attached to Drives
                  </div>
                  {r.used_in_drives && r.used_in_drives.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {r.used_in_drives.map((d) => (
                        <span key={`${d.internship_id}-${d.role}`} className="text-[12px] text-[#B4B2A8] bg-[#141413] border border-[#2E2E2B] rounded-[4px] px-2 py-0.5">
                          {d.company_name} — {d.role}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-[#95938A]">Not used in any application yet.</span>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-[#2E2E2B] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .downloadVaultResume(studentId, r.Resume_ID, `${r.Label}.pdf`)
                        .catch((err) => setBanner({ type: "error", message: err.message }))
                    }
                    className="inst-btn-secondary py-1.5 px-2.5 text-[12px]"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Download PDF
                  </button>
                  {!r.Is_Default && (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(r.Resume_ID)}
                      className="inst-btn-secondary py-1.5 px-2.5 text-[12px]"
                    >
                      <Star className="w-3.5 h-3.5" strokeWidth={1.75} />
                      Set Default
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDelete(r)}
                  disabled={r.used_in_drives && r.used_in_drives.length > 0}
                  title={
                    r.used_in_drives && r.used_in_drives.length > 0
                      ? "Cannot delete resume attached to an active application"
                      : "Delete resume"
                  }
                  className="inst-btn-danger py-1.5 px-2.5 text-[12px] disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="inst-card w-full max-w-[460px] max-h-[calc(100vh-2rem)] overflow-y-auto p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#2E2E2B] mb-4">
              <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">Upload Resume PDF</h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 text-[#95938A] hover:text-[#F5F4EF]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <form onSubmit={handleUpload} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Version Label
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Backend SDE V2"
                  value={uploadForm.label}
                  onChange={(e) => setUploadForm({ ...uploadForm, label: e.target.value })}
                  className="inst-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Resume File (PDF only)
                </label>
                <input
                  type="file"
                  accept=".pdf"
                  required
                  onChange={(e) =>
                    setUploadForm({ ...uploadForm, resume_pdf: e.target.files[0] || null })
                  }
                  className="inst-input text-xs"
                />
                <p className="text-xs text-[#95938A] mt-1 tracking-[0.03em]">
                  Skills will be extracted automatically. Status starts as Pending until TPO verification.
                </p>
              </div>

              <label className="flex items-center gap-2 text-[14px] text-[#F5F4EF]">
                <input
                  type="checkbox"
                  checked={uploadForm.set_default}
                  onChange={(e) => setUploadForm({ ...uploadForm, set_default: e.target.checked })}
                  className="w-4 h-4 accent-[#D97757]"
                />
                Set as default resume version
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="inst-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={uploading} className="inst-btn-primary">
                  {uploading ? "Uploading..." : "Upload & Parse"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
