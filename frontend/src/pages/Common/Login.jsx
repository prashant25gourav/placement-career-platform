import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail } from "lucide-react";
import api, { clearSession } from "../../api";

const INITIAL_REGISTER = {
  usn: "",
  name: "",
  dept: "CSE",
  semester: "7",
  batch_year: "2026",
  email: "",
  phone: "",
  cgpa: "",
  active_backlogs: "0",
  skills: "",
  password: "",
};

export default function Login() {
  const navigate = useNavigate();
  const [role, setRole] = useState("student"); // "student" | "admin"
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [regForm, setRegForm] = useState(INITIAL_REGISTER);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const fillDemo = (targetRole) => {
    setError("");
    setNotice("");
    setMode("login");
    if (targetRole === "student") {
      setRole("student");
      setEmail("rahul.sharma@rnsit.ac.in");
      setPassword("password123");
    } else {
      setRole("admin");
      setEmail("ramesh.kumar@rnsit.ac.in");
      setPassword("admin123");
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      clearSession();
      if (role === "student") {
        const res = await api.loginStudent({ email, password });
        const { student, token } = res.data;
        localStorage.setItem("token", token);
        localStorage.setItem("studentToken", token);
        localStorage.setItem("role", "student");
        localStorage.setItem("student", JSON.stringify(student));
        navigate("/student/dashboard", { replace: true });
      } else {
        const res = await api.loginFaculty({ email, password });
        const { faculty, token } = res.data;
        localStorage.setItem("token", token);
        localStorage.setItem("adminToken", token);
        localStorage.setItem("role", "admin");
        localStorage.setItem("faculty", JSON.stringify(faculty || {}));
        navigate("/admin/dashboard", { replace: true });
      }
    } catch (err) {
      setError(err.message || "Authentication failed. Verify your credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      await api.registerStudent({
        ...regForm,
        semester: regForm.semester ? Number(regForm.semester) : null,
        batch_year: regForm.batch_year ? Number(regForm.batch_year) : 2026,
        cgpa: regForm.cgpa !== "" ? Number(regForm.cgpa) : null,
        active_backlogs: Number(regForm.active_backlogs || 0),
      });
      setNotice("Student account created. Sign in with your registered email and password.");
      setEmail(regForm.email);
      setPassword("");
      setRegForm(INITIAL_REGISTER);
      setMode("login");
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row">
      {/* Left institutional panel */}
      <div className="lg:w-[44%] bg-[#1B365D] text-white p-8 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#132744]">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <div className="w-9 h-9 rounded-[6px] bg-white text-[#1B365D] font-mono-data text-[13px] font-semibold flex items-center justify-center">
              RN
            </div>
            <div>
              <div className="text-[14px] font-semibold leading-tight">
                RNS Institute of Technology
              </div>
              <div className="text-[12px] text-[#CBD5E1] leading-tight">
                Training &amp; Placement Office
              </div>
            </div>
          </div>

          <h1 className="text-[26px] lg:text-[32px] font-semibold tracking-[-0.02em] leading-tight max-w-[420px]">
            Placement &amp; Career Intelligence Platform
          </h1>
          <p className="mt-4 text-[14px] text-[#CBD5E1] leading-relaxed max-w-[440px]">
            Centralized portal for verified academic records, multi-resume version control,
            automated drive eligibility checks, skill-gap diagnostics, and interview scheduling.
          </p>

          <div className="mt-8 border-t border-white/15 pt-6 grid grid-cols-2 gap-4 max-w-[420px]">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#94A3B8] font-semibold">
                Tier Policy
              </div>
              <div className="mt-1 text-[13px] text-white">Standard / Dream / Super Dream</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#94A3B8] font-semibold">
                Verification Gate
              </div>
              <div className="mt-1 text-[13px] text-white">TPO-approved academics &amp; resumes</div>
            </div>
          </div>
        </div>

        <div className="mt-10 border border-white/15 rounded-[8px] bg-[#132744] p-4 max-w-[440px]">
          <div className="text-[11px] uppercase tracking-wider text-[#CBD5E1] font-semibold mb-2.5">
            Evaluation Demo Accounts
          </div>
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[#E2E8F0] font-medium">Student</div>
                <div className="font-mono-data text-[11.5px] text-[#94A3B8] truncate">
                  rahul.sharma@rnsit.ac.in / password123
                </div>
              </div>
              <button
                type="button"
                onClick={() => fillDemo("student")}
                className="shrink-0 px-2.5 py-1 text-[11.5px] font-medium rounded-[6px] border border-white/25 text-white hover:bg-white/10"
              >
                Use
              </button>
            </div>
            <div className="border-t border-white/10 pt-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[#E2E8F0] font-medium">Coordinator / Admin</div>
                <div className="font-mono-data text-[11.5px] text-[#94A3B8] truncate">
                  ramesh.kumar@rnsit.ac.in / admin123
                </div>
              </div>
              <button
                type="button"
                onClick={() => fillDemo("admin")}
                className="shrink-0 px-2.5 py-1 text-[11.5px] font-medium rounded-[6px] border border-white/25 text-white hover:bg-white/10"
              >
                Use
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth card */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-[440px] inst-card p-6 lg:p-8">
          <div className="mb-5">
            <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[#111827]">
              {mode === "register" ? "Student Registration" : "Sign in to Portal"}
            </h2>
            <p className="text-[13.5px] text-[#475569] mt-1">
              {mode === "register"
                ? "Create your student record to access active placement drives."
                : "Select your account type and enter institutional credentials."}
            </p>
          </div>

          {/* Role switch */}
          <div className="grid grid-cols-2 p-1 bg-[#EEF2F6] border border-[#DDE2E9] rounded-[6px] mb-5">
            <button
              type="button"
              onClick={() => {
                setRole("student");
                setError("");
                setNotice("");
              }}
              className={`py-1.5 text-[13px] font-medium rounded-[4px] transition-colors ${
                role === "student"
                  ? "bg-white text-[#1B365D] border border-[#DDE2E9]"
                  : "text-[#475569] hover:text-[#111827]"
              }`}
            >
              Student
            </button>
            <button
              type="button"
              onClick={() => {
                setRole("admin");
                setMode("login");
                setError("");
                setNotice("");
              }}
              className={`py-1.5 text-[13px] font-medium rounded-[4px] transition-colors ${
                role === "admin"
                  ? "bg-white text-[#1B365D] border border-[#DDE2E9]"
                  : "text-[#475569] hover:text-[#111827]"
              }`}
            >
              Coordinator / Admin
            </button>
          </div>

          {error && (
            <div className="mb-4 px-3 py-2.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] text-[13px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mb-4 px-3 py-2.5 rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534] text-[13px] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{notice}</span>
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#475569] mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={role === "student" ? "name@rnsit.ac.in" : "coordinator@rnsit.ac.in"}
                    className="inst-input pl-9"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#475569] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="inst-input pl-9"
                  />
                </div>
              </div>

              <button type="submit" disabled={loading} className="inst-btn-primary w-full py-2.5">
                {loading ? "Signing in..." : "Sign In"}
                {!loading && <ArrowRight className="w-4 h-4" strokeWidth={1.75} />}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    USN
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="1RN24CS001"
                    value={regForm.usn}
                    onChange={(e) => setRegForm({ ...regForm, usn: e.target.value.toUpperCase() })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    Branch
                  </label>
                  <select
                    value={regForm.dept}
                    onChange={(e) => setRegForm({ ...regForm, dept: e.target.value })}
                    className="inst-input"
                  >
                    <option value="CSE">CSE</option>
                    <option value="ISE">ISE</option>
                    <option value="AIML">AIML</option>
                    <option value="DS">DS</option>
                    <option value="ECE">ECE</option>
                    <option value="CSE-CY">CSE-CY</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                  className="inst-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                    className="inst-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={regForm.phone}
                    onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    CGPA
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    required
                    value={regForm.cgpa}
                    onChange={(e) => setRegForm({ ...regForm, cgpa: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    Backlogs
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={regForm.active_backlogs}
                    onChange={(e) => setRegForm({ ...regForm, active_backlogs: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    Sem
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="8"
                    value={regForm.semester}
                    onChange={(e) => setRegForm({ ...regForm, semester: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                    Batch
                  </label>
                  <input
                    type="number"
                    min="2024"
                    max="2032"
                    value={regForm.batch_year}
                    onChange={(e) => setRegForm({ ...regForm, batch_year: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                  Skills (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="Python, SQL, React, Docker"
                  value={regForm.skills}
                  onChange={(e) => setRegForm({ ...regForm, skills: e.target.value })}
                  className="inst-input"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  className="inst-input"
                />
              </div>

              <button type="submit" disabled={loading} className="inst-btn-primary w-full py-2.5 mt-1">
                {loading ? "Creating account..." : "Create Student Account"}
              </button>
            </form>
          )}

          {role === "student" && (
            <div className="mt-5 pt-4 border-t border-[#EEF2F6] text-center text-[13px] text-[#475569]">
              {mode === "login" ? (
                <>
                  New student?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError("");
                      setNotice("");
                    }}
                    className="font-medium text-[#1B365D] hover:underline"
                  >
                    Register account
                  </button>
                </>
              ) : (
                <>
                  Already registered?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError("");
                      setNotice("");
                    }}
                    className="font-medium text-[#1B365D] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
