import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Moon, Sun } from "lucide-react";
import api, { clearSession } from "../../api";
import { useTheme } from "../../context/ThemeContext";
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
  const { theme, toggleTheme } = useTheme();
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
    if (regForm.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (regForm.password.length > 128) {
      setError("Password must not exceed 128 characters.");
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
    "w-full h-[46px] px-3.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[12px] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors focus:border-[var(--brand-terracotta)]";

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:grid lg:grid-cols-[1fr_1fr]">
      {/* Left Open Editorial Column */}
      <div className="relative flex flex-col lg:min-h-0 px-6 py-7 sm:px-10 lg:px-14">
        <header className="mb-8 lg:mb-0 flex items-center justify-between gap-4">
          <div className="font-serif-display text-[19px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
            RNS Institute of Technology
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center justify-center transition-colors shrink-0"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center py-4 lg:py-8">
          <div className="w-full max-w-[460px] flex flex-col items-center">
            <h1 className="font-serif-display text-[34px] sm:text-[40px] font-medium tracking-[-0.015em] leading-[1.15] text-[var(--text-primary)] text-center">
              {mode === "register" ? "Student Registration" : "Placement & Career"}
            </h1>

            {/* Editorial Auth Card */}
            <div className="w-full mt-7 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-7 sm:p-8">
              {/* Segmented Student / Admin toggle */}
              <div className="grid grid-cols-2 p-1 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-full mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setRole("student");
                    setError("");
                    setNotice("");
                  }}
                  className={`h-[38px] text-[14.5px] font-medium rounded-full transition-colors ${
                    role === "student"
                      ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
                  className={`h-[38px] text-[14.5px] font-medium rounded-full transition-colors ${
                    role === "admin"
                      ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Admin
                </button>
              </div>

              {error && (
                <div className="mb-4 px-3.5 py-2.5 rounded-xl badge-danger text-[14.5px] font-normal flex items-start gap-2 whitespace-normal w-full">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="mb-4 px-3.5 py-2.5 rounded-xl badge-verified text-[14.5px] font-normal flex items-start gap-2 whitespace-normal w-full">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{notice}</span>
                </div>
              )}

              {mode === "login" ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-identifier"
                      className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5"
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
                      className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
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
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1"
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
                    className="w-full h-[46px] mt-1 rounded-full bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-[var(--brand-primary-fg)] text-[15px] font-medium transition-colors disabled:opacity-55"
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
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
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
                          usnInvalid ? "border-[var(--danger-text)]" : ""
                        }`}
                      />
                      {usnInvalid && (
                        <p className="text-xs text-[var(--danger-text)] mt-1 tracking-[0.03em]">
                          Format: 1RN24CY034
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="reg-branch"
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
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
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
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
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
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
                        emailInvalid ? "border-[var(--danger-text)]" : ""
                      }`}
                    />
                    {emailInvalid && (
                      <p className="text-xs text-[var(--danger-text)] mt-1 tracking-[0.03em]">
                        Must end with @rnsit.ac.in
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Password *
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={regForm.password}
                      onChange={(e) =>
                        setRegForm({ ...regForm, password: e.target.value })
                      }
                      placeholder="Minimum 8 characters"
                      className={inputClass}
                    />
                    <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                      Use 8–128 characters.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2">
                      <label
                        htmlFor="reg-phone"
                        className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1"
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
                        className={`${inputClass} font-mono-data text-[14.5px] px-2.5`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-sem"
                        className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1"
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
                        className={`${inputClass} font-mono-data text-[14.5px] px-2.5`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-batch"
                        className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1"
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
                        className={`${inputClass} font-mono-data text-[14.5px] px-2.5`}
                      />
                    </div>
                  </div>

                  <p className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">
                    Skills are extracted automatically when you upload a PDF resume after sign-in.
                  </p>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[46px] mt-1 rounded-full bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-[var(--brand-primary-fg)] text-[15px] font-medium transition-colors disabled:opacity-55"
                  >
                    {loading ? "Creating account..." : "Create Student Account"}
                  </button>
                </form>
              )}

              <div className="mt-5 text-center text-[14.5px] text-[var(--text-muted)]">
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
                      className="text-[var(--text-primary)] font-medium underline underline-offset-2 hover:text-[var(--brand-terracotta)]"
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
                      className="text-[var(--text-primary)] font-medium underline underline-offset-2 hover:text-[var(--brand-terracotta)]"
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
                className="px-4 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[14.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Demo Student
              </button>
              <button
                type="button"
                onClick={() => fillDemo("admin")}
                className="px-4 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[14.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Demo Admin
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Framed Campus Photo Panel */}
      <div className="hidden lg:flex p-8 xl:p-12 items-stretch min-h-screen">
        <div className="relative w-full h-full rounded-[20px] overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-default)]">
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
        <div className="relative h-[180px] rounded-[16px] overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-default)]">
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
