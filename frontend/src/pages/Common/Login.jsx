import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import api, { clearSession } from "../../api";
import {
  ALLOWED_BRANCHES,
  RNSIT_EMAIL_REGEX,
  USN_REGEX,
} from "../../constants/branches";

const INITIAL_REGISTER = {
  usn: "",
  name: "",
  branch: "CSE",
  email: "",
  password: "",
  phone: "",
  semester: "7",
  batch_year: "2026",
};

export default function Login() {
  const navigate = useNavigate();
  const [role, setRole] = useState("student"); // "student" | "admin"
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [regForm, setRegForm] = useState(INITIAL_REGISTER);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [heroError, setHeroError] = useState(false);

  const fillDemo = (targetRole) => {
    setError("");
    setNotice("");
    setMode("login");
    if (targetRole === "student") {
      setRole("student");
      setIdentifier("rahul.sharma@rnsit.ac.in");
      setPassword("password123");
    } else {
      setRole("admin");
      setIdentifier("ramesh.kumar@rnsit.ac.in");
      setPassword("admin123");
    }
  };

  const handleIdentifierChange = (val) => {
    if (role === "student" && !val.includes("@")) {
      setIdentifier(val.toUpperCase());
    } else {
      setIdentifier(val);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    const trimmed = identifier.trim();
    if (role === "admin" && !RNSIT_EMAIL_REGEX.test(trimmed)) {
      setError("Admin login requires an official @rnsit.ac.in email address.");
      return;
    }

    setLoading(true);
    try {
      clearSession();
      if (role === "student") {
        const normalizedId = trimmed.includes("@")
          ? trimmed.toLowerCase()
          : trimmed.toUpperCase();
        const res = await api.loginStudent({ identifier: normalizedId, password });
        const { student, token } = res.data;
        localStorage.setItem("token", token);
        localStorage.setItem("studentToken", token);
        localStorage.setItem("role", "student");
        localStorage.setItem("student", JSON.stringify(student));
        navigate("/student/dashboard", { replace: true });
      } else {
        const res = await api.loginFaculty({
          email: trimmed.toLowerCase(),
          password,
        });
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

    const cleanUsn = regForm.usn.trim().toUpperCase();
    const cleanEmail = regForm.email.trim().toLowerCase();

    if (!USN_REGEX.test(cleanUsn)) {
      setError("Invalid USN format. Use RNSIT VTU format such as 1RN24CY034.");
      return;
    }
    if (!RNSIT_EMAIL_REGEX.test(cleanEmail)) {
      setError("Only official @rnsit.ac.in email addresses are permitted.");
      return;
    }
    if (regForm.password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      await api.registerStudent({
        usn: cleanUsn,
        name: regForm.name.trim(),
        branch: regForm.branch,
        email: cleanEmail,
        password: regForm.password,
        phone: regForm.phone.trim() || null,
        semester: regForm.semester ? Number(regForm.semester) : null,
        batch_year: regForm.batch_year ? Number(regForm.batch_year) : 2026,
      });
      setNotice("Student account created. Sign in using your USN or @rnsit.ac.in email.");
      setIdentifier(cleanUsn);
      setPassword("");
      setRegForm(INITIAL_REGISTER);
      setMode("login");
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const usnInvalid =
    regForm.usn.trim().length > 0 && !USN_REGEX.test(regForm.usn.trim().toUpperCase());
  const emailInvalid =
    regForm.email.trim().length > 0 && !RNSIT_EMAIL_REGEX.test(regForm.email.trim());

  const inputClass =
    "w-full h-[44px] px-3.5 bg-[#262624] border border-[#3F3F3B] rounded-[10px] text-[15px] text-[#F5F4EF] placeholder:text-[#95938A] outline-none transition-colors focus:border-[#D97757]";

  return (
    <div className="min-h-screen bg-[#141413] text-[#F5F4EF] flex flex-col lg:grid lg:grid-cols-[1fr_1fr]">
      {/* Left Open Editorial Column */}
      <div className="relative flex flex-col lg:min-h-0 px-6 py-7 sm:px-10 lg:px-14">
        <header className="mb-8 lg:mb-0">
          <div className="font-serif-display text-[19px] font-medium tracking-[-0.01em] text-[#F5F4EF]">
            RNS Institute of Technology
          </div>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center py-4 lg:py-8">
          <div className="w-full max-w-[410px] flex flex-col items-center">
            <h1 className="font-serif-display text-[32px] sm:text-[36px] font-medium tracking-[-0.015em] leading-[1.15] text-[#F5F4EF] text-center">
              {mode === "register" ? "Create your profile" : "Placement & Career"}
            </h1>
            <p className="mt-2.5 text-[15.5px] text-[#B4B2A8] text-center">
              {mode === "register"
                ? "Register with your RNSIT USN and institutional email"
                : "Your platform for campus drives, records, and readiness"}
            </p>

            {/* Dark Editorial Card */}
            <div className="w-full mt-7 bg-[#1F1F1D] border border-[#2E2E2B] rounded-[18px] p-6">
              {/* Segmented Student / Admin toggle */}
              <div className="grid grid-cols-2 p-1 bg-[#141413] border border-[#2E2E2B] rounded-[10px] mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setRole("student");
                    setError("");
                    setNotice("");
                  }}
                  className={`h-[36px] text-[14px] font-medium rounded-[7px] transition-colors ${
                    role === "student"
                      ? "bg-[#262624] text-[#F5F4EF] border border-[#3F3F3B]"
                      : "text-[#95938A] hover:text-[#F5F4EF]"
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
                  className={`h-[36px] text-[14px] font-medium rounded-[7px] transition-colors ${
                    role === "admin"
                      ? "bg-[#262624] text-[#F5F4EF] border border-[#3F3F3B]"
                      : "text-[#95938A] hover:text-[#F5F4EF]"
                  }`}
                >
                  Admin
                </button>
              </div>

              {error && (
                <div className="mb-4 px-3.5 py-2.5 rounded-[10px] badge-danger text-[14px] font-normal flex items-start gap-2 whitespace-normal w-full">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="mb-4 px-3.5 py-2.5 rounded-[10px] badge-verified text-[14px] font-normal flex items-start gap-2 whitespace-normal w-full">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{notice}</span>
                </div>
              )}

              {mode === "login" ? (
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="login-identifier"
                      className="block text-[14px] font-medium text-[#B4B2A8] mb-1.5"
                    >
                      {role === "student" ? "USN or Email" : "Admin Email"}
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => handleIdentifierChange(e.target.value)}
                      placeholder={
                        role === "student"
                          ? "1RN24CY034 or name@rnsit.ac.in"
                          : "admin@rnsit.ac.in"
                      }
                      className={`${inputClass} ${
                        role === "student" && identifier && !identifier.includes("@")
                          ? "font-mono-data"
                          : ""
                      }`}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-[14px] font-medium text-[#B4B2A8] mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={`${inputClass} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#95938A] hover:text-[#F5F4EF] p-1"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                        ) : (
                          <Eye className="w-4 h-4" strokeWidth={1.75} />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[44px] mt-1 rounded-[10px] bg-[#FAF9F5] hover:bg-[#EAE8E1] text-[#141413] text-[15px] font-medium transition-colors disabled:opacity-55"
                  >
                    {loading
                      ? "Signing in..."
                      : role === "student"
                      ? "Continue as Student"
                      : "Continue as Admin"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-usn"
                        className="block text-xs font-medium text-[#B4B2A8] mb-1"
                      >
                        USN *
                      </label>
                      <input
                        id="reg-usn"
                        type="text"
                        required
                        maxLength={10}
                        placeholder="1RN24CY034"
                        value={regForm.usn}
                        onChange={(e) =>
                          setRegForm({ ...regForm, usn: e.target.value.toUpperCase() })
                        }
                        className={`${inputClass} font-mono-data ${
                          usnInvalid ? "border-[#FCA5A5]" : ""
                        }`}
                      />
                      {usnInvalid && (
                        <p className="text-xs text-[#FCA5A5] mt-1 tracking-[0.03em]">
                          Format: 1RN24CY034
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="reg-branch"
                        className="block text-xs font-medium text-[#B4B2A8] mb-1"
                      >
                        Branch *
                      </label>
                      <select
                        id="reg-branch"
                        required
                        value={regForm.branch}
                        onChange={(e) =>
                          setRegForm({ ...regForm, branch: e.target.value })
                        }
                        className={inputClass}
                      >
                        {ALLOWED_BRANCHES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-xs font-medium text-[#B4B2A8] mb-1"
                    >
                      Full Name *
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={regForm.name}
                      onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                      placeholder="Enter full name"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-medium text-[#B4B2A8] mb-1"
                    >
                      Email (@rnsit.ac.in) *
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={regForm.email}
                      onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                      placeholder="name@rnsit.ac.in"
                      className={`${inputClass} ${
                        emailInvalid ? "border-[#FCA5A5]" : ""
                      }`}
                    />
                    {emailInvalid && (
                      <p className="text-xs text-[#FCA5A5] mt-1 tracking-[0.03em]">
                        Must end with @rnsit.ac.in
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-medium text-[#B4B2A8] mb-1"
                    >
                      Password *
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      required
                      minLength={6}
                      value={regForm.password}
                      onChange={(e) =>
                        setRegForm({ ...regForm, password: e.target.value })
                      }
                      placeholder="Minimum 6 characters"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="col-span-2 sm:col-span-1">
                      <label
                        htmlFor="reg-phone"
                        className="block text-[12px] font-medium text-[#B4B2A8] mb-1"
                      >
                        Phone
                      </label>
                      <input
                        id="reg-phone"
                        type="text"
                        value={regForm.phone}
                        onChange={(e) =>
                          setRegForm({ ...regForm, phone: e.target.value })
                        }
                        placeholder="Optional"
                        className={`${inputClass} font-mono-data text-[14px] px-2.5`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-sem"
                        className="block text-[12px] font-medium text-[#B4B2A8] mb-1"
                      >
                        Sem
                      </label>
                      <input
                        id="reg-sem"
                        type="number"
                        min="1"
                        max="8"
                        value={regForm.semester}
                        onChange={(e) =>
                          setRegForm({ ...regForm, semester: e.target.value })
                        }
                        className={`${inputClass} font-mono-data text-[14px] px-2.5`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-batch"
                        className="block text-[12px] font-medium text-[#B4B2A8] mb-1"
                      >
                        Batch
                      </label>
                      <input
                        id="reg-batch"
                        type="number"
                        min="2024"
                        max="2032"
                        value={regForm.batch_year}
                        onChange={(e) =>
                          setRegForm({ ...regForm, batch_year: e.target.value })
                        }
                        className={`${inputClass} font-mono-data text-[14px] px-2.5`}
                      />
                    </div>
                  </div>

                  <p className="text-[12px] text-[#95938A] leading-relaxed">
                    Skills are extracted automatically when you upload a PDF resume after sign-in.
                  </p>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[44px] mt-1 rounded-[10px] bg-[#FAF9F5] hover:bg-[#EAE8E1] text-[#141413] text-[15px] font-medium transition-colors disabled:opacity-55"
                  >
                    {loading ? "Creating account..." : "Create Student Account"}
                  </button>
                </form>
              )}

              <div className="mt-4 text-center text-[14px] text-[#95938A]">
                {role === "admin" ? (
                  <span>Admin accounts are provisioned internally.</span>
                ) : mode === "login" ? (
                  <>
                    New student?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("register");
                        setError("");
                        setNotice("");
                      }}
                      className="text-[#F5F4EF] font-medium underline underline-offset-2 hover:text-[#D97757]"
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
                      className="text-[#F5F4EF] font-medium underline underline-offset-2 hover:text-[#D97757]"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Quiet pill-style demo quick-fill */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fillDemo("student")}
                className="px-3.5 py-1.5 rounded-[9px] bg-[#262624] border border-[#2E2E2B] hover:border-[#3F3F3B] text-[14px] font-medium text-[#B4B2A8] hover:text-[#F5F4EF] transition-colors"
              >
                Demo Student
              </button>
              <button
                type="button"
                onClick={() => fillDemo("admin")}
                className="px-3.5 py-1.5 rounded-[9px] bg-[#262624] border border-[#2E2E2B] hover:border-[#3F3F3B] text-[14px] font-medium text-[#B4B2A8] hover:text-[#F5F4EF] transition-colors"
              >
                Demo Admin
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Framed Campus Photo Panel */}
      <div className="hidden lg:flex p-8 xl:p-12 items-stretch min-h-screen">
        <div className="relative w-full h-full rounded-[20px] overflow-hidden bg-[#1F1F1D] border border-[#2E2E2B]">
          {!heroError && (
            <img
              src="/campus-hero.webp"
              alt="RNS Institute of Technology campus"
              onError={() => setHeroError(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
        </div>
      </div>

      {/* Mobile compact photo strip */}
      <div className="lg:hidden px-6 pb-8">
        <div className="relative h-[180px] rounded-[16px] overflow-hidden bg-[#1F1F1D] border border-[#2E2E2B]">
          {!heroError && (
            <img
              src="/campus-hero.webp"
              alt="RNS Institute of Technology campus"
              onError={() => setHeroError(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
        </div>
      </div>
    </div>
  );
}
