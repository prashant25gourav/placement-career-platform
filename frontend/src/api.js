export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

export function getStoredToken() {
  return (
    localStorage.getItem("token") ||
    localStorage.getItem("studentToken") ||
    localStorage.getItem("adminToken") ||
    ""
  );
}

export function getStoredUser() {
  const role = localStorage.getItem("role");
  if (role === "student") {
    try {
      return { role: "student", data: JSON.parse(localStorage.getItem("student") || "null") };
    } catch {
      return { role: "student", data: null };
    }
  }
  if (role === "admin") {
    try {
      return { role: "admin", data: JSON.parse(localStorage.getItem("faculty") || "null") };
    } catch {
      return { role: "admin", data: null };
    }
  }
  // Fallback for legacy session keys
  const stu = localStorage.getItem("student");
  if (stu) {
    try {
      return { role: "student", data: JSON.parse(stu) };
    } catch {
      return { role: null, data: null };
    }
  }
  if (localStorage.getItem("adminToken")) {
    return { role: "admin", data: { Name: "Admin" } };
  }
  return { role: null, data: null };
}

export function clearSession() {
  localStorage.removeItem("token");
  localStorage.removeItem("role");
  localStorage.removeItem("student");
  localStorage.removeItem("studentToken");
  localStorage.removeItem("adminToken");
  localStorage.removeItem("faculty");
}

function buildError(res, json) {
  const errObj = (json && json.error) || {};
  let msg = errObj.message || (json && json.message) || res.statusText || "Request failed";
  if (Array.isArray(errObj.reasons) && errObj.reasons.length > 0) {
    msg = `${msg}: ${errObj.reasons.join("; ")}`;
  }
  const error = new Error(msg);
  error.status = res.status;
  error.code = errObj.code || null;
  error.reasons = Array.isArray(errObj.reasons) ? errObj.reasons : [];
  error.reviewedBy = (json && json.reviewedBy) || errObj.reviewedBy || null;
  error.reviewedAt = (json && json.reviewedAt) || errObj.reviewedAt || null;
  error.currentStatus = (json && json.currentStatus) || errObj.currentStatus || null;
  error.payload = json;
  return error;
}

async function apiFetch(path, options = {}, { skipAuthRedirect = false, overrideToken = null } = {}) {
  const token = overrideToken !== null ? overrideToken : getStoredToken();
  const headers = { ...(options.headers || {}) };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (res.status === 401 && !skipAuthRedirect) {
    clearSession();
    if (window.location.pathname !== "/") {
      window.location.href = "/";
    }
  }

  if (!res.ok) {
    throw buildError(res, json);
  }
  return json;
}

export async function downloadAuthenticatedFile(path, fallbackFilename = "document.pdf") {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401) {
    clearSession();
    if (window.location.pathname !== "/") {
      window.location.href = "/";
    }
    throw new Error("Session expired. Please sign in again.");
  }
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const json = await res.json();
      message = (json.error && json.error.message) || json.message || message;
    } catch {
      // non-JSON response
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// --- Auth ---
export const registerStudent = (payload) =>
  apiFetch("/register-student", { method: "POST", body: JSON.stringify(payload) }, { skipAuthRedirect: true });

export const loginStudent = (payload) =>
  apiFetch("/login-student", { method: "POST", body: JSON.stringify(payload) }, { skipAuthRedirect: true });

export const registerFaculty = (payload) =>
  apiFetch("/register-faculty", { method: "POST", body: JSON.stringify(payload) }, { skipAuthRedirect: true });

export const loginFaculty = (payload) =>
  apiFetch("/login-faculty", { method: "POST", body: JSON.stringify(payload) }, { skipAuthRedirect: true });

export const adminAuth = (password) =>
  apiFetch("/auth/token", { method: "POST", body: JSON.stringify({ password }) }, { skipAuthRedirect: true });

export const changePassword = (payload) =>
  apiFetch("/auth/change-password", { method: "POST", body: JSON.stringify(payload) }, { skipAuthRedirect: true });

// --- Student Profile, Readiness & Academic Verification ---
export const getStudentProfile = (studentId) =>
  apiFetch(`/students/${studentId}`);

export const updateStudentProfile = (studentId, payload) =>
  apiFetch(`/students/${studentId}`, { method: "PUT", body: JSON.stringify(payload) });

export const getStudentReadiness = (studentId) =>
  apiFetch(`/students/${studentId}/readiness`);

export const getStudentEligibility = (studentId) =>
  apiFetch(`/students/${studentId}/eligibility`);

export const submitAcademicVerification = (studentId, formData) =>
  apiFetch(`/students/${studentId}/academic-verification`, { method: "POST", body: formData });

export const getStudentAcademicVerifications = (studentId) =>
  apiFetch(`/students/${studentId}/academic-verification`);

export const downloadAcademicProof = (reqId, filename = `academic_proof_${reqId}.pdf`) =>
  downloadAuthenticatedFile(`/admin/verifications/academics/${reqId}/proof`, filename);

// --- Multi-Resume Vault & Generator ---
export const getStudentResumes = (studentId) =>
  apiFetch(`/students/${studentId}/resumes`);

export const uploadStudentResumeVersion = (studentId, formData) =>
  apiFetch(`/students/${studentId}/resumes`, { method: "POST", body: formData });

export const generateStandardizedResume = (studentId, payload = {}) =>
  apiFetch(`/students/${studentId}/resumes/generate`, { method: "POST", body: JSON.stringify(payload) });

export const setDefaultResume = (studentId, resumeId) =>
  apiFetch(`/students/${studentId}/resumes/${resumeId}/default`, { method: "PATCH" });

export const deleteStudentResume = (studentId, resumeId) =>
  apiFetch(`/students/${studentId}/resumes/${resumeId}`, { method: "DELETE" });

export const downloadVaultResume = (studentId, resumeId, filename = "resume.pdf") =>
  downloadAuthenticatedFile(`/students/${studentId}/resumes/${resumeId}/download`, filename);

// --- Drives, Skill-Gap, Applications & Interviews ---
export const getInternships = () =>
  apiFetch("/internships");

export const getDriveSkillGap = (internshipId, studentId) =>
  apiFetch(`/drives/${internshipId}/skill-gap/${studentId}`);

export const applyInternship = (payload, token = null) =>
  apiFetch("/apply", { method: "POST", body: JSON.stringify(payload) }, { overrideToken: token });

export const getStudentApplications = (studentId) =>
  apiFetch(`/student-applications/${studentId}`);

export const getInterviews = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return apiFetch(`/interviews${qs ? `?${qs}` : ""}`);
};

// --- Offers ---
export const getOffers = (status = null) =>
  apiFetch(`/offers${status ? `?status=${encodeURIComponent(status)}` : ""}`);

export const submitDirectOffer = (formData) =>
  apiFetch("/offers", { method: "POST", body: formData });

export const downloadOfferLetter = (offerId, filename = `offer_letter_${offerId}.pdf`) =>
  downloadAuthenticatedFile(`/offers/${offerId}/letter`, filename);

// --- Notifications ---
export const getNotifications = () =>
  apiFetch("/notifications");

export const markNotificationRead = (id) =>
  apiFetch(`/notifications/${id}/read`, { method: "PATCH" });

// --- Reports ---
export const uploadReport = (formData, token = null) =>
  apiFetch("/upload-report", { method: "POST", body: formData }, { overrideToken: token });

export const listReports = () =>
  apiFetch("/reports");

export const downloadReport = async (reportId) => {
  const res = await fetch(`${API_BASE_URL}/reports/${reportId}/download`, {
    headers: getStoredToken() ? { Authorization: `Bearer ${getStoredToken()}` } : {},
  });
  if (!res.ok) throw new Error(`Download failed: ${res.statusText}`);
  return res;
};

// --- Admin Portal APIs ---
export const getApplications = () => apiFetch("/applications");
export const updateApplicationStatus = (payload, token = null) =>
  apiFetch("/update-status", { method: "PUT", body: JSON.stringify(payload) }, { overrideToken: token });

export const analyticsSummary = (token = null) =>
  apiFetch("/analytics/summary", {}, { overrideToken: token });
export const analyticsRecentActivities = (token = null) =>
  apiFetch("/analytics/recent-activities", {}, { overrideToken: token });
export const analyticsAppStatus = (token = null) =>
  apiFetch("/analytics/applications/status-breakdown", {}, { overrideToken: token });
export const analyticsBranchBreakdown = () =>
  apiFetch("/analytics/branch-breakdown");
export const analyticsCompanyBreakdown = () =>
  apiFetch("/analytics/company-breakdown");
export const analyticsSkillRadar = (limit = 12) =>
  apiFetch(`/analytics/skill-radar?limit=${limit}`);
export const analyticsDriveFunnel = (driveId) =>
  apiFetch(`/analytics/funnel/${driveId}`);
export const getAuditFeed = (params = {}) => {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""))
  ).toString();
  return apiFetch(`/admin/audit-feed${qs ? `?${qs}` : ""}`);
};
export const exportAnalyticsReport = (format, type) =>
  downloadAuthenticatedFile(
    `/analytics/export?format=${encodeURIComponent(format)}&type=${encodeURIComponent(type)}`,
    `rnsit_placement_${type}.${format}`
  );

// Admin Verifications Queue
export const adminListAcademicVerifications = (status = "Pending") =>
  apiFetch(`/admin/verifications/academics${status ? `?status=${encodeURIComponent(status)}` : ""}`);
export const adminReviewAcademicVerification = (reqId, payload) =>
  apiFetch(`/admin/verifications/academics/${reqId}`, { method: "PATCH", body: JSON.stringify(payload) });

export const adminListResumes = (status = "Pending") =>
  apiFetch(`/admin/verifications/resumes${status ? `?status=${encodeURIComponent(status)}` : ""}`);
export const adminReviewResume = (resumeId, payload) =>
  apiFetch(`/admin/verifications/resumes/${resumeId}`, { method: "PATCH", body: JSON.stringify(payload) });

export const adminReviewOffer = (offerId, payload) =>
  apiFetch(`/admin/offers/${offerId}`, { method: "PATCH", body: JSON.stringify(payload) });

// Faceted Student Directory
export const getStudents = (params = {}) => {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== "all" && v !== "ALL"))
  ).toString();
  return apiFetch(`/students${qs ? `?${qs}` : ""}`);
};

// Companies
export const getCompanies = () => apiFetch("/companies");
export const addCompany = (payload) =>
  apiFetch("/companies", { method: "POST", body: JSON.stringify(payload) });
export const deleteCompany = (id) =>
  apiFetch(`/companies/${id}`, { method: "DELETE" });

// Drives & Eligibility Inspector
export const addInternship = (payload, token = null) =>
  apiFetch("/add-internship", { method: "POST", body: JSON.stringify(payload) }, { overrideToken: token });
export const updateInternship = (id, payload) =>
  apiFetch(`/internships/${id}`, { method: "PUT", body: JSON.stringify(payload) });
export const deleteInternship = (id, token = null) =>
  apiFetch(`/delete-internship/${id}`, { method: "DELETE" }, { overrideToken: token });
export const getDriveEligibility = (driveId, recompute = false) =>
  apiFetch(`/drives/${driveId}/eligibility${recompute ? "?recompute=true" : ""}`);

// Interview Allocator
export const allocateInterviews = (payload) =>
  apiFetch("/interviews/allocate", { method: "POST", body: JSON.stringify(payload) });
export const deleteInterviewSlot = (slotId) =>
  apiFetch(`/interviews/${slotId}`, { method: "DELETE" });

// Broadcasts
export const sendBroadcast = (payload) =>
  apiFetch("/admin/notifications/broadcast", { method: "POST", body: JSON.stringify(payload) });

// Multi-Admin Provisioning (SUPER_ADMIN only)
export const listAdmins = () => apiFetch("/admin/admins");
export const createAdmin = (payload) =>
  apiFetch("/admin/admins", { method: "POST", body: JSON.stringify(payload) });
export const updateAdmin = (facultyId, payload) =>
  apiFetch(`/admin/admins/${facultyId}`, { method: "PATCH", body: JSON.stringify(payload) });

// Report file download (authenticated)
export const downloadReportFile = (reportId, filename = `report_${reportId}.pdf`) =>
  downloadAuthenticatedFile(`/reports/${reportId}/download`, filename);

export default {
  API_BASE_URL,
  getStoredToken,
  getStoredUser,
  clearSession,
  registerStudent,
  loginStudent,
  registerFaculty,
  loginFaculty,
  adminAuth,
  changePassword,
  getStudentProfile,
  updateStudentProfile,
  getStudentReadiness,
  getStudentEligibility,
  submitAcademicVerification,
  getStudentAcademicVerifications,
  downloadAcademicProof,
  getStudentResumes,
  uploadStudentResumeVersion,
  generateStandardizedResume,
  setDefaultResume,
  deleteStudentResume,
  downloadVaultResume,
  getInternships,
  getDriveSkillGap,
  applyInternship,
  getStudentApplications,
  getInterviews,
  getOffers,
  submitDirectOffer,
  downloadOfferLetter,
  getNotifications,
  markNotificationRead,
  uploadReport,
  listReports,
  downloadReport,
  getApplications,
  updateApplicationStatus,
  analyticsSummary,
  analyticsRecentActivities,
  analyticsAppStatus,
  analyticsBranchBreakdown,
  analyticsCompanyBreakdown,
  analyticsSkillRadar,
  analyticsDriveFunnel,
  getAuditFeed,
  exportAnalyticsReport,
  adminListAcademicVerifications,
  adminReviewAcademicVerification,
  adminListResumes,
  adminReviewResume,
  adminReviewOffer,
  getStudents,
  getCompanies,
  addCompany,
  deleteCompany,
  addInternship,
  updateInternship,
  deleteInternship,
  getDriveEligibility,
  allocateInterviews,
  deleteInterviewSlot,
  sendBroadcast,
  listAdmins,
  createAdmin,
  updateAdmin,
  downloadReportFile,
};
