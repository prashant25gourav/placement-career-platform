import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Common/Login";
import StudentDashboard from "./pages/Student/StudentDashboard";
import JobsHub from "./pages/Student/JobsHub";
import ResumeVault from "./pages/Student/ResumeVault";
import StudentProfile from "./pages/Student/StudentProfile";
import UploadReport from "./pages/Student/UploadReport";
import AdminDashboard from "./pages/Admin/AdminDashboard";
import VerifyApplications from "./pages/Admin/VerifyApplications";
import ReviewReports from "./pages/Admin/ReviewReports";
import ManageInternships from "./pages/Admin/ManageInternships";
import StudentDirectory from "./pages/Admin/StudentDirectory";
import CompanyDirectory from "./pages/Admin/CompanyDirectory";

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

        {/* Legacy student route redirects */}
        <Route path="/student" element={<Navigate to="/student/dashboard" replace />} />
        <Route path="/browse-jobs" element={<Navigate to="/student/jobs" replace />} />
        <Route path="/upload-report" element={<Navigate to="/student/reports" replace />} />

        {/* Existing Admin routes (rebuilt in Phase 2B) */}
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/verify-applications" element={<VerifyApplications />} />
        <Route path="/review-reports" element={<ReviewReports />} />
        <Route path="/manage-internships" element={<ManageInternships />} />
        <Route path="/students-directory" element={<StudentDirectory />} />
        <Route path="/companies-directory" element={<CompanyDirectory />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default App;
