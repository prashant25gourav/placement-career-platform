import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Lock, Save, Upload } from "lucide-react";
import Layout from "../../components/Layout";
import api, { getStoredUser } from "../../api";

function getInitials(name) {
  if (!name) return "ST";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function statusBadge(status) {
  if (status === "Approved") return "badge-verified";
  if (status === "Rejected") return "badge-danger";
  return "badge-warning";
}

export default function StudentProfile() {
  const { data: cachedStudent } = getStoredUser();
  const studentId = cachedStudent && cachedStudent.Student_ID;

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

  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [savingPw, setSavingPw] = useState(false);

  const loadAll = async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const [profRes, readyRes, reqRes] = await Promise.all([
        api.getStudentProfile(studentId),
        api.getStudentReadiness(studentId),
        api.getStudentAcademicVerifications(studentId),
      ]);
      const p = profRes.data;
      if (p) {
        setStudent(p);
        localStorage.setItem("student", JSON.stringify(p));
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
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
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
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSubmittingAcad(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setBanner(null);
    if (pwForm.new_password !== pwForm.confirm_password) {
      setBanner({ type: "error", message: "New password and confirmation do not match." });
      return;
    }
    setSavingPw(true);
    try {
      await api.changePassword({
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ current_password: "", new_password: "", confirm_password: "" });
      setBanner({ type: "success", message: "Password updated successfully." });
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <Layout
      title="Profile & Verification"
      subtitle="Manage profile links, submit academic verification requests, and update security credentials"
      requiredRole="student"
    >
      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[14px] flex items-start gap-2 ${
            banner.type === "error"
              ? "border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5]"
              : "border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.12)] text-[#86EFAC]"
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

      {/* Identity Summary */}
      {student && (
        <div className="inst-card p-5 mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-[6px] bg-[#262624] border border-[#3F3F3B] text-[#F5F4EF] font-semibold text-[16px] flex items-center justify-center shrink-0">
              {getInitials(student.Name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif-display text-[22px] font-medium leading-[1.25] text-[#F5F4EF]">{student.Name}</h2>
                <span className="font-mono-data badge-base badge-neutral">
                  {student.USN || "USN Pending"}
                </span>
              </div>
              <div className="text-[14px] text-[#B4B2A8] mt-0.5">
                {student.Dept} &middot; {student.Email}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <div className="text-right">
              <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                Readiness Score
              </div>
              <div className="font-mono-data text-[20px] font-semibold text-[#D97757]">
                {readiness ? `${readiness.score}%` : "—"}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Editable Profile Form */}
        <section className="lg:col-span-7 inst-card p-5">
          <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF] mb-1">
            Editable Profile Details
          </h3>
          <p className="text-xs text-[#95938A] mb-4">
            Verified academic fields (CGPA and Active Backlogs) are locked and updated exclusively via TPO verification.
          </p>

          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                Short Bio
              </label>
              <textarea
                rows={3}
                value={profileForm.bio}
                onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                placeholder="Brief technical focus and areas of interest"
                className="inst-input resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  GitHub URL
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
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  LinkedIn URL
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Batch Year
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
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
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
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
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
              <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                Technical Skills (comma-separated)
              </label>
              <input
                type="text"
                value={profileForm.skills}
                onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })}
                placeholder="Python, Flask, React, SQL, Docker"
                className="inst-input"
              />
            </div>

            <div className="pt-1">
              <button type="submit" disabled={savingProfile || loading} className="inst-btn-primary">
                <Save className="w-4 h-4" strokeWidth={1.75} />
                {savingProfile ? "Saving..." : "Save Profile"}
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Verified Academic Record + Change Password */}
        <div className="lg:col-span-5 space-y-5">
          {/* Anti-Fraud Academic Verification Gate */}
          <section className="inst-card p-5">
            <div className="flex items-center gap-2 mb-1">
              <Lock className="w-4 h-4 text-[#D97757]" strokeWidth={1.75} />
              <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                Academic Verification Gate
              </h3>
            </div>
            <p className="text-xs text-[#95938A] mb-3.5">
              Changes to verified academics require TPO approval with an official marksheet PDF.
            </p>

            {/* Read-only verified values */}
            <div className="grid grid-cols-2 gap-3 mb-4 p-3 rounded-[6px] bg-[#262624] border border-[#2E2E2B]">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                  Verified CGPA
                </div>
                <div className="font-mono-data text-[20px] font-semibold text-[#F5F4EF]">
                  {student && student.CGPA != null ? Number(student.CGPA).toFixed(2) : "—"}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                  Active Backlogs
                </div>
                <div className="font-mono-data text-[20px] font-semibold text-[#F5F4EF]">
                  {student ? student.Active_Backlogs ?? 0 : "—"}
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmitAcademicRequest} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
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
                  <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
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
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Marksheet / Result Proof (PDF)
                </label>
                <input
                  type="file"
                  accept=".pdf"
                  required
                  onChange={(e) => setAcadForm({ ...acadForm, proof_pdf: e.target.files[0] || null })}
                  className="inst-input text-xs"
                />
              </div>

              <button type="submit" disabled={submittingAcad} className="inst-btn-primary w-full">
                <Upload className="w-4 h-4" strokeWidth={1.75} />
                {submittingAcad ? "Submitting..." : "Submit Verification Request"}
              </button>
            </form>
          </section>

          {/* Change Password */}
          <section className="inst-card p-5">
            <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF] mb-3">Change Password</h3>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={pwForm.current_password}
                  onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
                  className="inst-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.new_password}
                  onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                  className="inst-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.confirm_password}
                  onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })}
                  className="inst-input"
                />
              </div>
              <button type="submit" disabled={savingPw} className="inst-btn-secondary w-full">
                {savingPw ? "Updating..." : "Update Password"}
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Academic Verification History */}
      <section className="inst-card mt-5 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#2E2E2B]">
          <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
            Academic Verification Request History
          </h3>
        </div>
        <div className="overflow-x-auto">
          {requests.length === 0 ? (
            <div className="p-6 text-center text-[14px] text-[#95938A]">
              No academic verification requests submitted yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                    Submitted
                  </th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                    CGPA Change
                  </th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                    Backlogs Change
                  </th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                    Status &amp; Remarks
                  </th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">
                    Proof
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E2E2B] text-[14px]">
                {requests.map((req) => (
                  <tr key={req.Request_ID}>
                    <td className="px-4 py-3 font-mono-data text-xs text-[#95938A] whitespace-nowrap">
                      {req.Created_At ? new Date(req.Created_At).toLocaleDateString("en-IN") : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[14px] text-[#F5F4EF] whitespace-nowrap">
                      {Number(req.Current_CGPA).toFixed(2)} →{" "}
                      <strong>{Number(req.Proposed_CGPA).toFixed(2)}</strong>
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[14px] text-[#F5F4EF] whitespace-nowrap">
                      {req.Current_Backlogs} → <strong>{req.Proposed_Backlogs}</strong>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`badge-base ${statusBadge(req.Status)}`}>{req.Status}</span>
                      {req.Admin_Remarks && (
                        <div className="text-[12px] text-[#B4B2A8] mt-0.5">
                          {req.Admin_Remarks}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          api
                            .downloadAcademicProof(req.Request_ID, `proof_${req.Request_ID}.pdf`)
                            .catch((err) => setBanner({ type: "error", message: err.message }))
                        }
                        className="inst-btn-secondary py-1 px-2.5 text-[12px]"
                      >
                        <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                        PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </Layout>
  );
}
