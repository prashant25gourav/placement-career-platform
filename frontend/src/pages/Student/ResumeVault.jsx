import { useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Download,
  Files,
  FileText,
  GraduationCap,
  Layers,
  MessageSquare,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api, { getStoredUser } from "../../api";
import { useToast } from "../../context/ToastContext";

function formatDisplayDate(val) {
  if (!val) return "-";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function StatusDotPill({ status }) {
  let dotColor = "var(--dot-ochre)";
  if (status === "Verified") dotColor = "var(--dot-sage)";
  else if (status === "Rejected" || status === "Outdated") dotColor = "var(--dot-rose)";
  return (
    <span className="status-pill text-[13.5px]">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      <span>{status}</span>
    </span>
  );
}

export default function ResumeVault() {
  const { data: cachedStudent } = getStoredUser();
  const studentId = cachedStudent && cachedStudent.Student_ID;
  const toast = useToast();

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
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [expandedSkills, setExpandedSkills] = useState({});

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
      const msg = `Resume uploaded (${skillCount} skills extracted) and queued for TPO verification.`;
      setBanner({ type: "success", message: msg });
      toast.success(msg);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Resume upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setBanner(null);
    try {
      const res = await api.generateStandardizedResume(studentId, { set_default: true });
      const msg = `Standardized RNSIT PDF resume generated and marked Verified (${res.data.label}).`;
      setBanner({ type: "success", message: msg });
      toast.success(msg);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to generate resume.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSetDefault = async (resumeId) => {
    setBanner(null);
    try {
      await api.setDefaultResume(studentId, resumeId);
      setBanner({ type: "success", message: "Default resume updated." });
      toast.success("Default resume updated.");
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to update default resume.");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      await api.deleteStudentResume(studentId, deleteTarget.Resume_ID);
      setBanner({ type: "success", message: `Deleted "${deleteTarget.Label}".` });
      toast.success(`Deleted "${deleteTarget.Label}".`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to delete resume.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const verifiedCount = resumes.filter((r) => r.Verification_Status === "Verified").length;
  const outdatedCount = resumes.filter((r) => r.is_outdated).length;
  const backlogsCount = student ? student.Active_Backlogs ?? 0 : 0;

  return (
    <Layout
      title="Resume Vault"
      requiredRole="student"
      headerActions={
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-full px-5 py-2.5 text-[14.5px] font-medium transition-colors disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            {generating ? "Generating..." : "Generate Resume"}
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inst-btn-primary px-5 py-2.5 text-[14.5px]"
          >
            <Upload className="w-4 h-4" strokeWidth={1.75} />
            Upload Resume
          </button>
        </div>
      }
    >
      {/* 4-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Files className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Total Versions</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {resumes.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <CheckCircle2 className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Verified</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {verifiedCount}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <AlertCircle className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Outdated</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {outdatedCount}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <GraduationCap className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Verified Record</span>
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <div className="inline-flex items-baseline gap-1.5">
              <span className="font-serif-display text-[36px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                {student && student.CGPA != null ? Number(student.CGPA).toFixed(2) : "-"}
              </span>
              <span className="text-[14px] text-[var(--text-muted)]">CGPA</span>
            </div>
            <div className="inline-flex items-baseline gap-1.5 border-l border-[var(--border-default)] pl-5">
              <span className="font-serif-display text-[36px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                {student ? backlogsCount : "-"}
              </span>
              <span className="text-[14px] text-[var(--text-muted)]">
                {backlogsCount === 1 ? "Backlog" : "Backlogs"}
              </span>
            </div>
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
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Resume Cards Grid */}
      {loading ? (
        <CardSkeleton count={2} />
      ) : resumes.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] py-12 px-6 text-center flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center">
            <FileText className="w-5 h-5 text-[var(--text-muted)]" strokeWidth={1.6} />
          </div>
          <div className="font-serif-display text-[22px] font-medium text-[var(--text-primary)]">
            No resumes in vault
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="inst-btn-secondary py-2 px-4 text-[14.5px]"
            >
              Generate Resume
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inst-btn-primary py-2 px-4 text-[14.5px]"
            >
              Upload Resume
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {resumes.map((r) => {
            const attached = r.used_in_drives || [];
            const skills = r.Parsed_Skills || [];
            const snapBl = r.Snapshot_Backlogs ?? 0;
            const isSkillsExpanded = Boolean(expandedSkills[r.Resume_ID]);
            const visibleSkills = isSkillsExpanded ? skills : skills.slice(0, 8);
            const hiddenSkillsCount = Math.max(0, skills.length - 8);

            return (
              <div
                key={r.Resume_ID}
                className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-6 flex flex-col transition-colors"
              >
                {/* Zone 1: Header & Snapshot Metadata */}
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center shrink-0">
                        <FileText className="w-[18px] h-[18px] text-[var(--text-secondary)]" strokeWidth={1.75} />
                      </div>
                      <h3
                        title={r.Label}
                        className="font-serif-display text-[24px] font-medium leading-[1.2] text-[var(--text-primary)] truncate"
                      >
                        {r.Label}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {r.Is_Default && (
                        <span className="badge-base tier-super-dream inline-flex items-center gap-1 text-[13.5px]">
                          <Star className="w-3 h-3" strokeWidth={2} />
                          Default
                        </span>
                      )}
                      <StatusDotPill status={r.Verification_Status} />
                      {r.is_outdated && <StatusDotPill status="Outdated" />}
                    </div>
                  </div>

                  {/* Snapshot Metadata Strip */}
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      <span className="font-mono-data text-[var(--text-primary)]">
                        {formatDisplayDate(r.Uploaded_At)}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      <span className="font-mono-data text-[var(--text-primary)]">
                        {Number(r.Snapshot_CGPA || 0).toFixed(2)}
                      </span>
                      <span className="text-[var(--text-muted)]">CGPA</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      <span className="font-mono-data text-[var(--text-primary)]">{snapBl}</span>
                      <span className="text-[var(--text-muted)]">
                        {snapBl === 1 ? "Backlog" : "Backlogs"}
                      </span>
                    </span>
                  </div>

                  {r.is_outdated && (
                    <div className="mt-3 inline-flex items-center gap-1.5 text-[14px] text-[var(--lock-text)]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Academic snapshot changed: upload or generate a new resume</span>
                    </div>
                  )}

                  {r.Admin_Remarks && (
                    <div className="mt-3 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[14px] text-[var(--text-secondary)] flex items-center gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      <span>{r.Admin_Remarks}</span>
                    </div>
                  )}
                </div>

                {/* Zone 2: Skills (capped at 8, expandable) */}
                <div className="mt-5 pt-4 border-t border-[var(--border-default)]">
                  <div className="flex items-center gap-2 mb-2.5">
                    <span className="text-[14px] font-medium text-[var(--text-secondary)]">
                      Skills
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[12.5px] text-[var(--text-muted)]">
                      {skills.length}
                    </span>
                  </div>
                  {skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {visibleSkills.map((s) => (
                        <span
                          key={s}
                          className="px-3 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[14px] text-[var(--text-primary)]"
                        >
                          {s}
                        </span>
                      ))}
                      {hiddenSkillsCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSkills((prev) => ({
                              ...prev,
                              [r.Resume_ID]: !isSkillsExpanded,
                            }))
                          }
                          className="px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          {isSkillsExpanded ? "Show less" : `+${hiddenSkillsCount} more`}
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[14.5px] text-[var(--text-muted)]">None detected</span>
                  )}
                </div>

                {/* Zone 3: Attached Drives */}
                <div className="mt-4 pt-4 border-t border-[var(--border-default)]">
                  <div className="flex items-center gap-2 mb-2.5">
                    <span className="text-[14px] font-medium text-[var(--text-secondary)]">
                      Attached Drives
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[12.5px] text-[var(--text-muted)]">
                      {attached.length}
                    </span>
                  </div>
                  {attached.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {attached.map((d) => (
                        <span
                          key={`${d.internship_id}-${d.role}`}
                          className="px-3 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[14px] text-[var(--text-primary)]"
                        >
                          {d.company_name} &middot; {d.role}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[14.5px] text-[var(--text-muted)]">Not attached</span>
                  )}
                </div>

                {/* Zone 4: Footer Actions (pinned cleanly to bottom) */}
                <div className="mt-auto pt-5">
                  <div className="pt-4 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        api
                          .downloadVaultResume(studentId, r.Resume_ID, `${r.Label}.pdf`)
                          .catch((err) => setBanner({ type: "error", message: err.message }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--text-primary)] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                      Download PDF
                    </button>
                    {!r.Is_Default && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(r.Resume_ID)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <Star className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                        Set Default
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(r)}
                    disabled={attached.length > 0}
                    title={
                      attached.length > 0
                        ? "Cannot delete resume attached to an active application"
                        : "Delete resume"
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--dot-rose)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--lock-text)] disabled:opacity-40 disabled:hover:border-[var(--border-default)] disabled:hover:text-[var(--text-muted)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Delete
                  </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Resume PDF"
        maxWidth="max-w-[460px]"
        busy={uploading}
      >
        <form onSubmit={handleUpload} className="space-y-4">
          <div>
            <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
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
            <label className="block text-[13.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Resume File (PDF only)
            </label>
            <input
              type="file"
              accept=".pdf"
              required
              onChange={(e) =>
                setUploadForm({ ...uploadForm, resume_pdf: e.target.files[0] || null })
              }
              className="inst-input text-[13.5px]"
            />
            <p className="text-[13.5px] text-[var(--text-muted)] mt-1 tracking-[0.03em]">
              Skills will be extracted automatically. Status starts as Pending until TPO verification.
            </p>
          </div>

          <label className="flex items-center gap-2 text-[14.5px] text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={uploadForm.set_default}
              onChange={(e) => setUploadForm({ ...uploadForm, set_default: e.target.checked })}
              className="w-4 h-4 accent-[var(--brand-terracotta)]"
            />
            Set as default resume version
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              disabled={uploading}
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
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Resume Version"
        message={
          deleteTarget
            ? `Delete resume version "${deleteTarget.Label}" from your vault? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete Resume"
        busy={deleting}
      />
    </Layout>
  );
}
