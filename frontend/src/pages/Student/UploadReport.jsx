import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import api, { getStoredUser } from "../../api";
import { useToast } from "../../context/ToastContext";

const ALLOWED_EXTENSIONS = [".pdf"];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateSelectedFile(candidate) {
  if (!candidate) return null;
  const lowerName = candidate.name.toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt) {
    return "Only PDF internship reports (.pdf) are allowed.";
  }
  if (candidate.size > MAX_FILE_SIZE_BYTES) {
    return "File exceeds the 10 MB limit.";
  }
  return null;
}

export default function UploadReport() {
  const { data: student } = getStoredUser();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState(null);

  const applyFile = (candidate) => {
    if (!candidate) return;
    const errorMsg = validateSelectedFile(candidate);
    if (errorMsg) {
      setBanner({ type: "error", message: errorMsg });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setBanner(null);
    setFile(candidate);
  };

  const handleClearFile = () => {
    setFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (dropped) {
      applyFile(dropped);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBanner(null);
    if (!student || !student.Student_ID) {
      setBanner({ type: "error", message: "Sign in as a student before submitting a report." });
      return;
    }
    if (!file) {
      setBanner({ type: "error", message: "Select a PDF report file." });
      return;
    }

    const submittedTitle = title.trim();
    const submittedFilename = file.name;

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("student_id", student.Student_ID);
      if (submittedTitle) fd.append("title", submittedTitle);
      if (notes.trim()) fd.append("description", notes.trim());

      await api.uploadReport(fd);
      setTitle("");
      setNotes("");
      handleClearFile();
      const msg = `Submitted "${submittedTitle || submittedFilename}" for TPO verification.`;
      setBanner({ type: "success", message: msg });
      toast.success(msg);
    } catch (err) {
      const msg = err.message || "Report upload failed.";
      setBanner({ type: "error", message: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const isReady = Boolean(title.trim() && file);
  const statusText = !file
    ? "Attach document to submit"
    : !title.trim()
      ? "Enter title to submit"
      : "Ready to submit";

  return (
    <Layout
      title="Internship Reports"
      requiredRole="student"
      headerActions={
        <span className="status-pill px-4 py-2 text-[13.5px] font-medium text-[var(--text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
          <span>TPO Verification</span>
        </span>
      }
    >
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
      >
        {/* Left 5 Columns: Tactile Drag-and-Drop Upload Zone */}
        <section className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6 flex flex-col">
          <input
            ref={fileInputRef}
            id="report-file-input"
            type="file"
            accept=".pdf"
            onChange={(e) => applyFile(e.target.files[0] || null)}
            className="sr-only"
          />

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex-1 min-h-[320px] rounded-2xl border border-dashed transition-colors flex flex-col ${
              isDragging
                ? "border-[var(--brand-terracotta)] bg-[var(--bg-elevated)]"
                : "border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 hover:border-[var(--brand-terracotta)]/60 hover:bg-[var(--bg-elevated)]"
            }`}
          >
            {!file ? (
              <label
                htmlFor="report-file-input"
                className="w-full h-full flex-1 flex flex-col items-center justify-center text-center p-8 cursor-pointer normal-case tracking-normal"
              >
                <div className="w-14 h-14 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex items-center justify-center mb-4">
                  <UploadCloud
                    className="w-6 h-6 text-[var(--brand-terracotta)]"
                    strokeWidth={1.75}
                  />
                </div>
                <div className="font-serif-display text-[20px] font-medium leading-[1.25] text-[var(--text-primary)]">
                  Drop report here
                </div>
                <div className="text-[14px] text-[var(--text-muted)] mt-1">
                  or click to browse
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                  <span className="px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)]">
                    PDF Only
                  </span>
                  <span className="px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)]">
                    Max 10 MB
                  </span>
                </div>
              </label>
            ) : (
              <div className="w-full h-full flex-1 flex items-center justify-center p-8">
                <div className="w-full max-w-[360px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-6 flex flex-col items-center text-center">
                  <div className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center mb-4">
                    <FileText
                      className="w-5 h-5 text-[var(--brand-terracotta)]"
                      strokeWidth={1.75}
                    />
                  </div>

                  <div
                    className="text-[15.5px] font-medium text-[var(--text-primary)] leading-snug break-all line-clamp-2"
                    title={file.name}
                  >
                    {file.name}
                  </div>
                  <div className="font-mono-data text-[13.5px] text-[var(--text-muted)] mt-1">
                    {formatFileSize(file.size)}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current && fileInputRef.current.click()}
                      className="px-4 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--text-muted)] text-[13.5px] font-medium text-[var(--text-primary)] transition-colors"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleClearFile}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--dot-rose)]/60 text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--dot-rose)] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right 7 Columns: Report Details Form Card */}
        <section className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Report Details
            </h2>

            {banner && (
              <div
                className={`px-4 py-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] border-l-2 text-[14.5px] text-[var(--text-primary)] flex items-center justify-between gap-3 ${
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
                  <span className="min-w-0 break-words">{banner.message}</span>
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

            <div>
              <label className="block text-[13.5px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Backend Engineering Internship Report"
                className="inst-input h-11 text-[14.5px] bg-[var(--bg-elevated)]"
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                Summary
              </label>
              <textarea
                rows={6}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key modules, tech stack, and outcomes"
                className="inst-input text-[14.5px] bg-[var(--bg-elevated)] resize-y"
              />
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 text-[14px] text-[var(--text-secondary)]">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0 transition-colors"
                style={{
                  backgroundColor: isReady ? "var(--dot-sage)" : "var(--text-muted)",
                }}
              />
              <span>{statusText}</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto inst-btn-primary px-6 py-2.5 text-[14.5px]"
            >
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              {submitting ? "Uploading..." : "Submit Report"}
            </button>
          </div>
        </section>
      </form>
    </Layout>
  );
}
