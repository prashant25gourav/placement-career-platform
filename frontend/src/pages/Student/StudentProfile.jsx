import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  FileDown,
  FileUp,
  GraduationCap,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import UserAvatar from "../../components/UserAvatar";
import api, { getStoredUser, updateStoredUser } from "../../api";
import { useToast } from "../../context/ToastContext";

const ACCEPTED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ACCEPTED_PHOTO_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

function validateClientPhoto(file) {
  if (!file) return "Select an image file to upload.";
  const hasValidType = !file.type || ACCEPTED_PHOTO_TYPES.has(file.type.toLowerCase());
  const hasValidExt = ACCEPTED_PHOTO_EXT_RE.test(file.name || "");
  if (!hasValidType || !hasValidExt) {
    return "Please choose a JPG, PNG, or WebP image.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "Image exceeds the 2 MB limit.";
  }
  return null;
}

function formatDisplayDate(val) {
  if (!val) return "-";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function StatusDotPill({ status }) {
  let dotColor = "var(--dot-ochre)";
  if (status === "Approved") dotColor = "var(--dot-sage)";
  else if (status === "Rejected") dotColor = "var(--dot-rose)";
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

export default function StudentProfile() {
  const { data: cachedStudent } = getStoredUser();
  const studentId = cachedStudent && cachedStudent.Student_ID;
  const toast = useToast();

  const [student, setStudent] = useState(cachedStudent);
  const [readiness, setReadiness] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  const [profileForm, setProfileForm] = useState({
    bio: "",
    github_url: "",
    linkedin_url: "",
    batch_year: "",
    semester: "",
    phone: "",
    skills: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [acadForm, setAcadForm] = useState({
    proposed_cgpa: "",
    proposed_backlogs: "0",
    proof_pdf: null,
  });
  const [submittingAcad, setSubmittingAcad] = useState(false);

  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [pwFeedback, setPwFeedback] = useState(null);
  const [savingPw, setSavingPw] = useState(false);

  const photoInputRef = useRef(null);
  const photoMutationSeqRef = useRef(0);
  const latestPhotoMetaRef = useRef({
    has_photo: Boolean(cachedStudent && cachedStudent.has_photo),
    photo_updated_at: (cachedStudent && cachedStudent.photo_updated_at) || null,
    photo_url: (cachedStudent && cachedStudent.photo_url) || null,
  });
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);

  const loadAll = async () => {
    if (!studentId) return;
    const startPhotoSeq = photoMutationSeqRef.current;
    setLoading(true);
    try {
      const [profRes, readyRes, reqRes] = await Promise.all([
        api.getStudentProfile(studentId),
        api.getStudentReadiness(studentId),
        api.getStudentAcademicVerifications(studentId),
      ]);
      const p = profRes.data;
      if (p) {
        const mergedProfile =
          photoMutationSeqRef.current !== startPhotoSeq
            ? { ...p, ...latestPhotoMetaRef.current }
            : p;
        if (photoMutationSeqRef.current === startPhotoSeq) {
          latestPhotoMetaRef.current = {
            has_photo: Boolean(p.has_photo),
            photo_updated_at: p.photo_updated_at || null,
            photo_url: p.photo_url || null,
          };
        }
        setStudent(mergedProfile);
        updateStoredUser("student", mergedProfile);
        setProfileForm({
          bio: p.Bio || "",
          github_url: p.GitHub_URL || "",
          linkedin_url: p.LinkedIn_URL || "",
          batch_year: p.Batch_Year != null ? String(p.Batch_Year) : "",
          semester: p.Semester != null ? String(p.Semester) : "",
          phone: p.Phone || "",
          skills: p.Skills || "",
        });
        setAcadForm((prev) => ({
          ...prev,
          proposed_cgpa: p.CGPA != null ? String(p.CGPA) : "",
          proposed_backlogs: String(p.Active_Backlogs ?? 0),
        }));
      }
      setReadiness(readyRes.data || null);
      setRequests(reqRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load profile." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setBanner(null);
    try {
      await api.updateStudentProfile(studentId, {
        bio: profileForm.bio,
        github_url: profileForm.github_url,
        linkedin_url: profileForm.linkedin_url,
        batch_year: profileForm.batch_year !== "" ? Number(profileForm.batch_year) : null,
        semester: profileForm.semester !== "" ? Number(profileForm.semester) : null,
        phone: profileForm.phone,
        skills: profileForm.skills,
      });
      setBanner({ type: "success", message: "Profile updated successfully." });
      toast.success("Profile updated successfully.");
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitAcademicRequest = async (e) => {
    e.preventDefault();
    if (!acadForm.proof_pdf) {
      setBanner({ type: "error", message: "Attach a marksheet or result PDF as proof." });
      return;
    }
    setSubmittingAcad(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("proposed_cgpa", acadForm.proposed_cgpa);
      fd.append("proposed_backlogs", acadForm.proposed_backlogs);
      fd.append("proof_pdf", acadForm.proof_pdf);
      await api.submitAcademicVerification(studentId, fd);
      setAcadForm((prev) => ({ ...prev, proof_pdf: null }));
      setBanner({
        type: "success",
        message: "Academic verification request submitted for TPO review.",
      });
      toast.success("Academic verification request submitted for TPO review.");
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to submit verification request.");
    } finally {
      setSubmittingAcad(false);
    }
  };

  const handlePhotoFileChange = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || uploadingPhoto || removingPhoto) return;
    setBanner(null);

    const validationError = validateClientPhoto(file);
    if (validationError) {
      setBanner({ type: "error", message: validationError });
      toast.error(validationError);
      return;
    }

    setUploadingPhoto(true);
    try {
      const res = await api.uploadStudentPhoto(file);
      const data = (res && res.data) || {};
      const patch = {
        has_photo: Boolean(data.has_photo),
        photo_updated_at: data.photo_updated_at || null,
        photo_url: data.photo_url || null,
      };
      photoMutationSeqRef.current += 1;
      latestPhotoMetaRef.current = patch;
      setStudent((prev) => (prev ? { ...prev, ...patch } : prev));
      updateStoredUser("student", patch);
      setBanner({ type: "success", message: "Profile photo updated." });
      toast.success("Profile photo updated.");
    } catch (err) {
      const msg = err.message || "Failed to upload profile photo.";
      setBanner({ type: "error", message: msg });
      toast.error(msg);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (uploadingPhoto || removingPhoto) return;
    setBanner(null);
    setRemovingPhoto(true);
    try {
      await api.deleteStudentPhoto();
      const patch = {
        has_photo: false,
        photo_updated_at: null,
        photo_url: null,
      };
      photoMutationSeqRef.current += 1;
      latestPhotoMetaRef.current = patch;
      setStudent((prev) => (prev ? { ...prev, ...patch } : prev));
      updateStoredUser("student", patch);
      setBanner({ type: "success", message: "Profile photo removed." });
      toast.success("Profile photo removed.");
    } catch (err) {
      const msg = err.message || "Failed to remove profile photo.";
      setBanner({ type: "error", message: msg });
      toast.error(msg);
    } finally {
      setRemovingPhoto(false);
    }
  };

  const openPasswordModal = () => {
    setPwFeedback(null);
    setPwForm({ current_password: "", new_password: "", confirm_password: "" });
    setPwModalOpen(true);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwFeedback(null);
    if (pwForm.new_password.length < 8) {
      setPwFeedback({ type: "error", message: "New password must be at least 8 characters." });
      return;
    }
    if (pwForm.new_password.length > 128) {
      setPwFeedback({ type: "error", message: "New password must not exceed 128 characters." });
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwFeedback({ type: "error", message: "New password and confirmation do not match." });
      return;
    }
    setSavingPw(true);
    try {
      await api.changePassword({
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ current_password: "", new_password: "", confirm_password: "" });
      setPwFeedback({ type: "success", message: "Password updated successfully." });
      setBanner({ type: "success", message: "Password updated successfully." });
      toast.success("Password updated successfully.");
    } catch (err) {
      setPwFeedback({ type: "error", message: err.message });
      toast.error(err.message || "Failed to update password.");
    } finally {
      setSavingPw(false);
    }
  };

  const parsedSkills = profileForm.skills
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const readinessScore = readiness ? Math.max(0, Math.min(100, Number(readiness.score) || 0)) : 0;

  return (
    <Layout
      title="Profile & Verification"
      requiredRole="student"
      headerActions={
        <button
          type="button"
          onClick={openPasswordModal}
          className="inline-flex items-center gap-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-full px-5 py-2.5 text-[14.5px] font-medium transition-colors"
        >
          <KeyRound className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
          Change Password
        </button>
      }
    >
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

      {/* Refined Identity, Photo & Readiness Strip */}
      {student && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-5 flex flex-wrap items-center justify-between gap-5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-5 min-w-0">
            <UserAvatar
              kind="student"
              id={student.Student_ID}
              name={student.Name}
              hasPhoto={Boolean(student.has_photo)}
              photoVersion={student.photo_updated_at || ""}
              size="lg"
              className="border-[var(--border-strong)]"
            />
            <div className="min-w-0 space-y-2.5">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-serif-display text-[24px] font-medium leading-[1.2] text-[var(--text-primary)]">
                    {student.Name}
                  </h2>
                  <span className="font-mono-data text-[14px] px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                    {student.USN || "USN Pending"}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14.5px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                    <span>{student.Dept}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Mail className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                    <span className="truncate" title={student.Email}>
                      {student.Email}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={photoInputRef}
                  type="file"
                  disabled={uploadingPhoto || removingPhoto}
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoFileChange}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto || removingPhoto}
                  onClick={() => photoInputRef.current && photoInputRef.current.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:bg-[var(--bg-surface)] text-[13.5px] font-medium text-[var(--text-primary)] disabled:opacity-50 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  {uploadingPhoto
                    ? "Uploading..."
                    : student.has_photo
                    ? "Change Photo"
                    : "Upload Photo"}
                </button>
                {student.has_photo && (
                  <button
                    type="button"
                    disabled={uploadingPhoto || removingPhoto}
                    onClick={handleRemovePhoto}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] font-medium text-[var(--danger-text)] disabled:opacity-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {removingPhoto ? "Removing..." : "Remove"}
                  </button>
                )}
                <span className="text-[12.5px] text-[var(--text-muted)]">
                  JPG, PNG, or WebP. Max 2 MB.
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
            <div className="flex items-baseline gap-2">
              <span className="font-serif-display text-[28px] font-medium leading-none text-[var(--text-primary)] tabular-nums">
                {readiness ? `${readiness.score}%` : "-"}
              </span>
              <span className="text-[14px] text-[var(--text-muted)]">Readiness</span>
            </div>
            <div className="w-[120px] h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--brand-terracotta)] transition-all duration-300"
                style={{ width: `${readiness ? readinessScore : 0}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Balanced 2-Column Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Columns: Profile Details */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            <h3 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
              Profile Details
            </h3>

            <div>
              <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                Bio
              </label>
              <textarea
                rows={3}
                value={profileForm.bio}
                onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                placeholder="Brief technical focus and areas of interest"
                className="inst-input resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  GitHub
                </label>
                <input
                  type="url"
                  value={profileForm.github_url}
                  onChange={(e) => setProfileForm({ ...profileForm, github_url: e.target.value })}
                  placeholder="https://github.com/username"
                  className="inst-input"
                />
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  LinkedIn
                </label>
                <input
                  type="url"
                  value={profileForm.linkedin_url}
                  onChange={(e) => setProfileForm({ ...profileForm, linkedin_url: e.target.value })}
                  placeholder="https://linkedin.com/in/username"
                  className="inst-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  Batch
                </label>
                <input
                  type="number"
                  min="2024"
                  max="2032"
                  value={profileForm.batch_year}
                  onChange={(e) => setProfileForm({ ...profileForm, batch_year: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  Semester
                </label>
                <input
                  type="number"
                  min="1"
                  max="8"
                  value={profileForm.semester}
                  onChange={(e) => setProfileForm({ ...profileForm, semester: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  Phone
                </label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            </div>

            <div>
              <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                Skills
              </label>
              <input
                type="text"
                value={profileForm.skills}
                onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })}
                placeholder="Python, Flask, React, SQL, Docker"
                className="inst-input"
              />
              {parsedSkills.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {parsedSkills.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13.5px] text-[var(--text-secondary)]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-[var(--border-default)]">
            <button
              type="submit"
              disabled={savingProfile || loading}
              className="inst-btn-primary px-6 py-2.5 rounded-full text-[14.5px]"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} />
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>

        {/* Right 5 Columns: Academic Verification */}
        <form
          onSubmit={handleSubmitAcademicRequest}
          className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
              <h3 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
                Academic Verification
              </h3>
            </div>

            {/* Current Verified Snapshot Strip */}
            <div className="bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-2xl p-4 grid grid-cols-2 divide-x divide-[var(--border-default)]">
              <div>
                <div className="text-[13.5px] text-[var(--text-muted)]">Verified CGPA</div>
                <div className="font-serif-display text-[30px] leading-none font-medium text-[var(--text-primary)] tabular-nums mt-1.5">
                  {student && student.CGPA != null ? Number(student.CGPA).toFixed(2) : "-"}
                </div>
              </div>
              <div className="pl-4">
                <div className="text-[13.5px] text-[var(--text-muted)]">Active Backlogs</div>
                <div className="font-serif-display text-[30px] leading-none font-medium text-[var(--text-primary)] tabular-nums mt-1.5">
                  {student ? student.Active_Backlogs ?? 0 : "-"}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  Proposed CGPA
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  required
                  value={acadForm.proposed_cgpa}
                  onChange={(e) => setAcadForm({ ...acadForm, proposed_cgpa: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
                  Proposed Backlogs
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={acadForm.proposed_backlogs}
                  onChange={(e) => setAcadForm({ ...acadForm, proposed_backlogs: e.target.value })}
                  className="inst-input font-mono-data"
                />
              </div>
            </div>

            <div>
              <span className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5">
                Marksheet Proof (PDF)
              </span>
              <label className="bg-[var(--bg-elevated)] border border-dashed border-[var(--border-strong)] hover:border-[var(--text-muted)] rounded-xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors">
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) =>
                    setAcadForm({ ...acadForm, proof_pdf: e.target.files[0] || null })
                  }
                  className="sr-only"
                />
                <span className="flex items-center gap-2.5 min-w-0 text-[14.5px]">
                  <FileUp
                    className={`w-4 h-4 shrink-0 ${
                      acadForm.proof_pdf ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                    }`}
                    strokeWidth={1.75}
                  />
                  <span
                    className={`truncate ${
                      acadForm.proof_pdf ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                    }`}
                    title={acadForm.proof_pdf ? acadForm.proof_pdf.name : undefined}
                  >
                    {acadForm.proof_pdf ? acadForm.proof_pdf.name : "Select marksheet PDF"}
                  </span>
                </span>
                <span className="shrink-0 px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[13.5px] font-medium text-[var(--text-secondary)]">
                  {acadForm.proof_pdf ? "Change" : "Browse"}
                </span>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-default)]">
            <button
              type="submit"
              disabled={submittingAcad}
              className="inst-btn-primary w-full py-2.5 rounded-full text-[14.5px]"
            >
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              {submittingAcad ? "Submitting..." : "Submit Request"}
            </button>
          </div>
        </form>
      </div>

      {/* Verification History (Minimal Cards) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2.5">
          <h3 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[var(--text-primary)]">
            Verification History
          </h3>
          <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[13.5px] text-[var(--text-secondary)]">
            {requests.length}
          </span>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] divide-y divide-[var(--border-default)] overflow-hidden">
          {requests.length === 0 ? (
            <div className="px-6 py-8 text-center text-[14.5px] text-[var(--text-muted)]">
              No verification requests yet
            </div>
          ) : (
            requests.map((req) => (
              <div
                key={req.Request_ID}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px]">
                    <span className="inline-flex items-center gap-1.5">
                      <GraduationCap
                        className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="font-mono-data text-[var(--text-primary)]">
                        {Number(req.Current_CGPA).toFixed(2)} →{" "}
                        {Number(req.Proposed_CGPA).toFixed(2)}
                      </span>
                      <span className="text-[var(--text-muted)]">CGPA</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Layers
                        className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="font-mono-data text-[var(--text-primary)]">
                        {req.Current_Backlogs} → {req.Proposed_Backlogs}
                      </span>
                      <span className="text-[var(--text-muted)]">Backlogs</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar
                        className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="font-mono-data text-[var(--text-secondary)]">
                        {formatDisplayDate(req.Created_At)}
                      </span>
                    </span>
                  </div>
                  {req.Admin_Remarks && (
                    <div className="flex items-start gap-1.5 text-[14px] text-[var(--text-secondary)]">
                      <MessageSquare
                        className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5"
                        strokeWidth={1.75}
                      />
                      <span>{req.Admin_Remarks}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <StatusDotPill status={req.Status} />
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .downloadAcademicProof(req.Request_ID, `proof_${req.Request_ID}.pdf`)
                        .catch((err) => setBanner({ type: "error", message: err.message }))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[14px] font-medium text-[var(--text-primary)] transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    Proof PDF
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Change Password Modal */}
      <Modal
        open={pwModalOpen}
        onClose={() => setPwModalOpen(false)}
        title="Change Password"
        busy={savingPw}
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          {pwFeedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] border-l-2 text-[14.5px] text-[var(--text-primary)] flex items-center gap-2 ${
                pwFeedback.type === "error"
                  ? "border-l-[var(--dot-rose)]"
                  : "border-l-[var(--dot-sage)]"
              }`}
            >
              {pwFeedback.type === "error" ? (
                <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--dot-sage)]" strokeWidth={1.75} />
              )}
              <span>{pwFeedback.message}</span>
            </div>
          )}

          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
              Current Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={pwForm.current_password}
              onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
              className="inst-input"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={pwForm.new_password}
              onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
              placeholder="8–128 characters"
              className="inst-input"
            />
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Use 8–128 characters.
            </p>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={pwForm.confirm_password}
              onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })}
              className="inst-input"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingPw}
              onClick={() => setPwModalOpen(false)}
              className="inst-btn-secondary rounded-full px-5 py-2 text-[14.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPw}
              className="inst-btn-primary rounded-full px-5 py-2 text-[14.5px]"
            >
              {savingPw ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
