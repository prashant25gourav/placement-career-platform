import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Common/Login";
import StudentDashboard from "./pages/Student/StudentDashboard";
import JobsHub from "./pages/Student/JobsHub";
import ResumeVault from "./pages/Student/ResumeVault";
import StudentProfile from "./pages/Student/StudentProfile";
import UploadReport from "./pages/Student/UploadReport";
import AdminDashboard from "./pages/Admin/AdminDashboard";
import VerificationQueue from "./pages/Admin/VerificationQueue";
import ManageDrives from "./pages/Admin/ManageDrives";
import VerifyApplications from "./pages/Admin/VerifyApplications";
import InterviewAllocator from "./pages/Admin/InterviewAllocator";
import StudentDirectory from "./pages/Admin/StudentDirectory";
import CompanyDirectory from "./pages/Admin/CompanyDirectory";
import ReviewReports from "./pages/Admin/ReviewReports";
import Broadcasts from "./pages/Admin/Broadcasts";
import ManageAdmins from "./pages/Admin/ManageAdmins";

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Login />} />

        {/* Phase 2A: Student Portal */}
        <Route path="/student/dashboard" element={<StudentDashboard />} />
        <Route path="/student/jobs" element={<JobsHub />} />
        <Route path="/student/resumes" element={<ResumeVault />} />
        <Route path="/student/profile" element={<StudentProfile />} />
        <Route path="/student/reports" element={<UploadReport />} />

        {/* Legacy student redirects */}
        <Route path="/student" element={<Navigate to="/student/dashboard" replace />} />
        <Route path="/browse-jobs" element={<Navigate to="/student/jobs" replace />} />
        <Route path="/upload-report" element={<Navigate to="/student/reports" replace />} />

        {/* Phase 2B: Admin Command Portal */}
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
    </Router>
  );
}

export default App;
