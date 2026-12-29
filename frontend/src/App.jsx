import { Component, lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Common/Login";
import { ToastProvider } from "./context/ToastContext";

// Route-level code splitting for fast initial load & low tab-switch memory
const StudentDashboard = lazy(() => import("./pages/Student/StudentDashboard"));
const JobsHub = lazy(() => import("./pages/Student/JobsHub"));
const ResumeVault = lazy(() => import("./pages/Student/ResumeVault"));
const StudentProfile = lazy(() => import("./pages/Student/StudentProfile"));
const UploadReport = lazy(() => import("./pages/Student/UploadReport"));

const AdminDashboard = lazy(() => import("./pages/Admin/AdminDashboard"));
const VerificationQueue = lazy(() => import("./pages/Admin/VerificationQueue"));
const ManageDrives = lazy(() => import("./pages/Admin/ManageDrives"));
const VerifyApplications = lazy(() => import("./pages/Admin/VerifyApplications"));
const InterviewAllocator = lazy(() => import("./pages/Admin/InterviewAllocator"));
const StudentDirectory = lazy(() => import("./pages/Admin/StudentDirectory"));
const CompanyDirectory = lazy(() => import("./pages/Admin/CompanyDirectory"));
const ReviewReports = lazy(() => import("./pages/Admin/ReviewReports"));
const Broadcasts = lazy(() => import("./pages/Admin/Broadcasts"));
const ManageAdmins = lazy(() => import("./pages/Admin/ManageAdmins"));

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen w-full flex items-center justify-center p-6"
          style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
        >
          <div
            className="max-w-[420px] w-full rounded-[20px] p-6 text-center space-y-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
            }}
          >
            <h1 className="font-serif-display text-[24px] font-medium">
              Page failed to load
            </h1>
            <p className="text-[14px]" style={{ color: "var(--text-secondary)" }}>
              A required view could not be downloaded. Reload to try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inst-btn-primary px-5 py-2 text-[14px]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RouteFallback() {
  return (
    <div
      className="min-h-screen w-full flex items-center justify-center"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-muted)" }}
    >
      <div className="text-[14px] font-medium tracking-[0.02em]">Loading...</div>
    </div>
  );
}

function App() {
  return (
    <ToastProvider>
      <Router>
        <RouteErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
          <Route path="/" element={<Login />} />

          {/* Student Portal */}
          <Route path="/student/dashboard" element={<StudentDashboard />} />
          <Route path="/student/jobs" element={<JobsHub />} />
          <Route path="/student/resumes" element={<ResumeVault />} />
          <Route path="/student/profile" element={<StudentProfile />} />
          <Route path="/student/reports" element={<UploadReport />} />

          {/* Legacy student redirects */}
          <Route path="/student" element={<Navigate to="/student/dashboard" replace />} />
          <Route path="/browse-jobs" element={<Navigate to="/student/jobs" replace />} />
          <Route path="/upload-report" element={<Navigate to="/student/reports" replace />} />

          {/* Admin Command Portal */}
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/verifications" element={<VerificationQueue />} />
          <Route path="/admin/drives" element={<ManageDrives />} />
          <Route path="/admin/applications" element={<VerifyApplications />} />
          <Route path="/admin/interviews" element={<InterviewAllocator />} />
          <Route path="/admin/students" element={<StudentDirectory />} />
          <Route path="/admin/companies" element={<CompanyDirectory />} />
          <Route path="/admin/reports" element={<ReviewReports />} />
          <Route path="/admin/broadcasts" element={<Broadcasts />} />
          <Route path="/admin/admins" element={<ManageAdmins />} />

          {/* Legacy admin redirects */}
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/manage-internships" element={<Navigate to="/admin/drives" replace />} />
          <Route path="/verify-applications" element={<Navigate to="/admin/applications" replace />} />
          <Route path="/review-reports" element={<Navigate to="/admin/reports" replace />} />
          <Route path="/students-directory" element={<Navigate to="/admin/students" replace />} />
          <Route path="/companies-directory" element={<Navigate to="/admin/companies" replace />} />

            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </Router>
    </ToastProvider>
  );
}

export default App;
