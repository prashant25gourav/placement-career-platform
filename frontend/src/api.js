export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const DEFAULT_GET_CACHE_TTL_MS = 30_000;
const _getCache = new Map(); // cacheKey -> { data, expiresAt }
const _inFlightGets = new Map(); // cacheKey -> Promise
let _cacheGeneration = 0;

export function clearApiCache() {
  _cacheGeneration += 1;
  _getCache.clear();
  _inFlightGets.clear();
}

function invalidateCachePath(targetPath) {
  _cacheGeneration += 1;
  for (const key of Array.from(_getCache.keys())) {
    if (key.endsWith(`::${targetPath}`)) {
      _getCache.delete(key);
    }
  }
  for (const key of Array.from(_inFlightGets.keys())) {
    if (key.endsWith(`::${targetPath}`)) {
      _inFlightGets.delete(key);
    }
  }
}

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
  clearApiCache();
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

async function apiFetch(
  path,
  options = {},
  {
    skipAuthRedirect = false,
    overrideToken = null,
    force = false,
    cacheTtlMs = DEFAULT_GET_CACHE_TTL_MS,
    responseType = "json",
  } = {}
) {
  const method = String(options.method || "GET").toUpperCase();
  const token = overrideToken !== null ? overrideToken : getStoredToken();
  const isCacheableGet =
    method === "GET" &&
    responseType !== "blob" &&
    cacheTtlMs > 0;
  const cacheKey = isCacheableGet ? `${token || "anon"}::${path}` : null;

  if (isCacheableGet && !force) {
    const cached = _getCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const existing = _inFlightGets.get(cacheKey);
    if (existing) {
      return existing;
    }
  }

  const startGeneration = _cacheGeneration;
  const headers = { ...(options.headers || {}) };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  let exec;
  exec = (async () => {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      method,
      headers,
    });

    if (responseType === "blob") {
      if (!res.ok) {
        let json;
        try {
          json = await res.json();
        } catch {
          json = null;
        }
        throw buildError(res, json);
      }
      return res.blob();
    }

    let json;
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
      // On 409 conflict during a mutation, server state changed externally; invalidate GET cache
      if (method !== "GET" && res.status === 409) {
        clearApiCache();
      }
      throw buildError(res, json);
    }

    // Any successful mutation invalidates cached GET data immediately
    if (method !== "GET") {
      clearApiCache();
    } else if (
      isCacheableGet &&
      startGeneration === _cacheGeneration &&
      _inFlightGets.get(cacheKey) === exec
    ) {
      _getCache.set(cacheKey, {
        data: json,
        expiresAt: Date.now() + cacheTtlMs,
      });
    }

    return json;
  })();

  if (isCacheableGet) {
    _inFlightGets.set(cacheKey, exec);
    try {
      return await exec;
    } finally {
      if (_inFlightGets.get(cacheKey) === exec) {
        _inFlightGets.delete(cacheKey);
      }
    }
  }

  return exec;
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
  const disposition = res.headers.get("Content-Disposition") || "";
  let resolvedFilename = fallbackFilename;
  const utf8Match = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  const plainMatch = disposition.match(/filename\s*=\s*"?([^";]+)"?/i);
  if (utf8Match && utf8Match[1]) {
    try {
      resolvedFilename = decodeURIComponent(utf8Match[1].trim());
    } catch {
      resolvedFilename = utf8Match[1].trim();
    }
  } else if (plainMatch && plainMatch[1]) {
    resolvedFilename = plainMatch[1].trim();
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = resolvedFilename;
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
export const getInternships = (opts = {}) =>
  apiFetch("/internships", {}, opts);

export const getDriveSkillGap = (internshipId, studentId) =>
  apiFetch(`/drives/${internshipId}/skill-gap/${studentId}`);

export const applyInternship = (payload, token = null) =>
  apiFetch("/apply", { method: "POST", body: JSON.stringify(payload) }, { overrideToken: token });

export const getStudentApplications = (studentId, opts = {}) =>
  apiFetch(`/student-applications/${studentId}`, {}, opts);

export const getInterviews = (params = {}, opts = {}) => {
  const qs = new URLSearchParams(params).toString();
  return apiFetch(`/interviews${qs ? `?${qs}` : ""}`, {}, opts);
};

// --- Offers ---
export const getOffers = (status = null, opts = {}) =>
  apiFetch(`/offers${status ? `?status=${encodeURIComponent(status)}` : ""}`, {}, opts);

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
export const getApplications = (opts = {}) => apiFetch("/applications", {}, opts);
export const updateApplicationStatus = (payload, token = null) =>
  apiFetch("/update-status", { method: "PUT", body: JSON.stringify(payload) }, { overrideToken: token });

export const analyticsSummary = (token = null, opts = {}) =>
  apiFetch("/analytics/summary", {}, { overrideToken: token, ...opts });
export const analyticsRecentActivities = (token = null, opts = {}) =>
  apiFetch("/analytics/recent-activities", {}, { overrideToken: token, ...opts });
export const analyticsAppStatus = (token = null, opts = {}) =>
  apiFetch("/analytics/applications/status-breakdown", {}, { overrideToken: token, ...opts });
export const analyticsBranchBreakdown = (opts = {}) =>
  apiFetch("/analytics/branch-breakdown", {}, opts);
export const analyticsCompanyBreakdown = (opts = {}) =>
  apiFetch("/analytics/company-breakdown", {}, opts);
export const analyticsSkillRadar = (limit = 12, opts = {}) =>
  apiFetch(`/analytics/skill-radar?limit=${limit}`, {}, opts);
export const analyticsDriveFunnel = (driveId, opts = {}) =>
  apiFetch(`/analytics/funnel/${driveId}`, {}, opts);
export const getAuditFeed = (params = {}, opts = {}) => {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""))
  ).toString();
  return apiFetch(`/admin/audit-feed${qs ? `?${qs}` : ""}`, {}, opts);
};
export const exportAnalyticsReport = (format, type) =>
  downloadAuthenticatedFile(
    `/analytics/export?format=${encodeURIComponent(format)}&type=${encodeURIComponent(type)}`,
    `rnsit_placement_${type}.${format}`
  );

// Admin Verifications Queue
export const adminListAcademicVerifications = (status = "Pending", opts = {}) =>
  apiFetch(`/admin/verifications/academics${status ? `?status=${encodeURIComponent(status)}` : ""}`, {}, opts);
export const adminReviewAcademicVerification = (reqId, payload) =>
  apiFetch(`/admin/verifications/academics/${reqId}`, { method: "PATCH", body: JSON.stringify(payload) });

export const adminListResumes = (status = "Pending", opts = {}) =>
  apiFetch(`/admin/verifications/resumes${status ? `?status=${encodeURIComponent(status)}` : ""}`, {}, opts);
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
export const updateDriveStatus = (driveId, status) =>
  apiFetch(`/drives/${driveId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
export const deleteInternship = (id, token = null) =>
  apiFetch(`/delete-internship/${id}`, { method: "DELETE" }, { overrideToken: token });
export const getDriveEligibility = async (driveId, recompute = false, opts = {}) => {
  const basePath = `/drives/${driveId}/eligibility`;
  if (recompute) {
    const res = await apiFetch(`${basePath}?recompute=true`, {}, { ...opts, force: true });
    invalidateCachePath(basePath);
    return res;
  }
  return apiFetch(basePath, {}, opts);
};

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
  clearApiCache,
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
  updateDriveStatus,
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
