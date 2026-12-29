import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  User,
  UserCog,
  Users,
  X,
} from "lucide-react";
import api, { clearSession, getStoredToken, getStoredUser } from "../api";
import { useTheme } from "../context/ThemeContext";
import UserAvatar from "./UserAvatar";
import AdminProfileModal from "./AdminProfileModal";

const STUDENT_NAV = [
  { to: "/student/dashboard", label: "Overview", icon: LayoutGrid },
  { to: "/student/jobs", label: "Jobs & Offers", icon: Briefcase },
  { to: "/student/resumes", label: "Resume Vault", icon: FileText },
  { to: "/student/profile", label: "Profile", icon: User },
  { to: "/student/reports", label: "Reports", icon: ClipboardList },
];

const ADMIN_PRIMARY_NAV = [
  { to: "/admin/dashboard", label: "Analytics", icon: BarChart3 },
  { to: "/admin/drives", label: "Drives", icon: Briefcase },
  { to: "/admin/applications", label: "Applications", icon: ClipboardCheck },
  { to: "/admin/verifications", label: "Verifications", icon: ShieldCheck },
  { to: "/admin/interviews", label: "Interviews", icon: CalendarClock },
];

const ADMIN_MORE_NAV = [
  { to: "/admin/students", label: "Students", icon: Users },
  { to: "/admin/companies", label: "Companies", icon: Building2 },
  { to: "/admin/reports", label: "Reports", icon: ClipboardList },
  { to: "/admin/broadcasts", label: "Broadcasts", icon: Megaphone },
  { to: "/admin/admins", label: "Manage Admins", icon: UserCog },
];

function formatNotifTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

export default function Layout({
  title,
  subtitle,
  requiredRole = "student",
  hideHeader = false,
  headerActions,
  children,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState("all"); // "all" | "unread"
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [adminProfileOpen, setAdminProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sessionState, setSessionState] = useState(() => getStoredUser());

  const moreRef = useRef(null);
  const notifRef = useRef(null);
  const userRef = useRef(null);

  const token = getStoredToken();
  const { role, data: user } = sessionState;

  useEffect(() => {
    const syncUser = () => setSessionState(getStoredUser());
    window.addEventListener("rnsit:user-updated", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("rnsit:user-updated", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, []);

  useEffect(() => {
    if (!token || (requiredRole && role !== requiredRole)) {
      navigate("/", { replace: true });
    }
  }, [token, role, requiredRole, navigate]);

  const fetchNotifications = async () => {
    if (!token) return;
    try {
      const res = await api.getNotifications();
      const payload = res.data || {};
      setNotifications(payload.notifications || []);
      setUnreadCount(Number(payload.unread_count || 0));
    } catch {
      // Non-blocking in shell header
    }
  };

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 45000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkRead = async (notificationId) => {
    try {
      await api.markNotificationRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.Notification_ID === notificationId ? { ...n, Is_Read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore transient error
    }
  };

  const handleLogout = () => {
    clearSession();
    navigate("/", { replace: true });
  };

  const isAdmin = requiredRole === "admin" || role === "admin";
  const adminRole = String((user && user.Admin_Role) || "COORDINATOR").toUpperCase();
  const isSuperAdmin = isAdmin && adminRole === "SUPER_ADMIN";
  const assignedBranches = Array.isArray(user && user.assigned_branches)
    ? user.assigned_branches
    : String((user && user.Assigned_Branches) || (user && user.Dept) || "")
        .split(",")
        .map((b) => b.trim())
        .filter(Boolean);
  const roleBadgeLabel = isSuperAdmin
    ? "Super Admin"
    : `Coordinator · ${assignedBranches.length > 0 ? assignedBranches.join(", ") : "Scoped"}`;

  const moreNavItems = isAdmin
    ? ADMIN_MORE_NAV.filter((item) => (item.to === "/admin/admins" ? isSuperAdmin : true))
    : [];
  const primaryItems = isAdmin ? ADMIN_PRIMARY_NAV : STUDENT_NAV;
  const allMobileItems = isAdmin ? [...ADMIN_PRIMARY_NAV, ...moreNavItems] : STUDENT_NAV;
  const isMoreActive =
    isAdmin && moreNavItems.some((item) => location.pathname.startsWith(item.to));

  const displayName = (user && user.Name) || (isAdmin ? "Admin" : "Student");
  const displayMeta =
    role === "student"
      ? (user && (user.USN || user.Dept)) || "Student"
      : roleBadgeLabel;

  const pillClass = (isActive) =>
    `inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-3 xl:px-4 2xl:px-5 py-2.5 text-[14px] xl:text-[14.5px] 2xl:text-[15.5px] font-medium transition-colors ${
      isActive
        ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] shadow-sm"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
    }`;

  const visibleNotifications =
    notifFilter === "unread"
      ? notifications.filter((n) => !n.Is_Read)
      : notifications;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Floating Top Pill Navigation Shell */}
      <header className="sticky top-0 z-30 h-[84px] bg-[var(--bg-sidebar)] backdrop-blur-md border-b border-[var(--border-default)]">
        <div className="max-w-[1520px] w-full mx-auto h-full px-6 lg:px-10 flex items-center justify-between gap-5">
          {/* Left: Pure Typography Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate(isAdmin ? "/admin/dashboard" : "/student/dashboard")}
            className="text-left min-w-0 shrink-0 rounded-lg"
          >
            <div className="font-serif-display text-[21px] font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-tight whitespace-nowrap">
              RNS Institute of Technology
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-[13.5px] text-[var(--text-muted)] leading-tight tracking-[0.015em]">
                Placement Portal
              </span>
              {isAdmin ? (
                <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[12.5px] font-medium text-[var(--text-secondary)] leading-none whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: isSuperAdmin ? "var(--brand-terracotta)" : "var(--dot-sage)",
                    }}
                  />
                  {roleBadgeLabel}
                </span>
              ) : (
                <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[12.5px] font-medium text-[var(--text-secondary)] leading-none whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: "var(--dot-sage)" }}
                  />
                  {user && user.Dept ? `Student · ${user.Dept}` : "Student"}
                </span>
              )}
            </div>
          </button>

          {/* Center: Floating Pill Nav Bar (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-full p-1.5 shrink-0"
          >
            {primaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => pillClass(isActive)}
                >
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

            {isAdmin && (
              <div className="relative" ref={moreRef}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen((v) => !v);
                    setNotifOpen(false);
                    setUserMenuOpen(false);
                  }}
                  className={`inline-flex items-center gap-1 ${pillClass(isMoreActive)}`}
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                >
                  More
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${moreOpen ? "rotate-180" : ""}`}
                    strokeWidth={1.75}
                  />
                </button>

                {moreOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2.5 w-[210px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl p-1.5 z-40"
                  >
                    {moreNavItems.map((item) => {
                      const MoreIcon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          role="menuitem"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 text-[14.5px] rounded-lg transition-colors ${
                              isActive
                                ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] font-medium"
                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                            }`
                          }
                        >
                          {MoreIcon && (
                            <MoreIcon className="w-[15px] h-[15px] shrink-0" strokeWidth={1.75} />
                          )}
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* Right: Theme Toggle, Circular Bell, Pill User Menu, Mobile Hamburger */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="w-11 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center justify-center transition-colors"
            >
              {theme === "dark" ? (
                <Sun className="w-[18px] h-[18px]" strokeWidth={1.75} />
              ) : (
                <Moon className="w-[18px] h-[18px]" strokeWidth={1.75} />
              )}
            </button>

            {/* Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setUserMenuOpen(false);
                  setMoreOpen(false);
                }}
                className="relative w-11 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center justify-center transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-[18px] h-[18px]" strokeWidth={1.75} />
                {unreadCount > 0 && (
                  <span className="font-mono-data absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-[var(--brand-terracotta)] text-[#FAF9F5] text-[12.5px] font-semibold flex items-center justify-center">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed left-4 right-4 top-[92px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-3 sm:w-[400px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl overflow-hidden z-40">
                  <div className="px-4 pt-4 pb-3 border-b border-[var(--border-default)] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-serif-display text-[21px] font-medium text-[var(--text-primary)]">
                        Notifications
                      </span>
                      <span className="font-mono-data text-[13.5px] text-[var(--text-muted)]">
                        {unreadCount} unread
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)]">
                      {[
                        { id: "all", label: "All", count: notifications.length },
                        { id: "unread", label: "Unread", count: unreadCount },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setNotifFilter(tab.id)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[13.5px] font-medium transition-colors ${
                            notifFilter === tab.id
                              ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {tab.label}
                          <span className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="max-h-[380px] overflow-y-auto divide-y divide-[var(--border-default)]">
                    {visibleNotifications.length === 0 ? (
                      <div className="px-4 py-10 text-center text-[14.5px] text-[var(--text-muted)]">
                        {notifFilter === "unread"
                          ? "All notifications have been read."
                          : "No notifications recorded."}
                      </div>
                    ) : (
                      visibleNotifications.slice(0, 12).map((n) => (
                        <div
                          key={n.Notification_ID}
                          className={`px-4 py-3.5 ${
                            n.Is_Read ? "bg-[var(--bg-surface)]" : "bg-[var(--bg-elevated)]/60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                {!n.Is_Read && (
                                  <span
                                    aria-hidden="true"
                                    className="w-2 h-2 rounded-full bg-[var(--brand-terracotta)] shrink-0"
                                  />
                                )}
                                <span className="text-[14.5px] font-medium text-[var(--text-primary)] truncate">
                                  {n.Title}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mb-1.5">
                                <span className="badge-base badge-neutral text-[12.5px] py-0.5 px-2.5">
                                  {n.Category}
                                </span>
                                <span className="font-mono-data text-[13.5px] text-[var(--text-muted)]">
                                  {formatNotifTime(n.Created_At)}
                                </span>
                              </div>
                              <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                                {n.Message}
                              </p>
                            </div>
                            {!n.Is_Read && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n.Notification_ID)}
                                className="shrink-0 p-1.5 rounded-full border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                                title="Mark as read"
                                aria-label="Mark notification as read"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Pill User Menu (Desktop / Tablet) */}
            <div className="relative hidden sm:block" ref={userRef}>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifOpen(false);
                  setMoreOpen(false);
                }}
                className="flex items-center gap-2.5 pl-1.5 pr-4 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] transition-colors"
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <UserAvatar
                  kind={isAdmin ? "admin" : "student"}
                  id={isAdmin ? user && user.Faculty_ID : user && user.Student_ID}
                  name={displayName}
                  hasPhoto={Boolean(user && user.has_photo)}
                  photoVersion={(user && user.photo_updated_at) || ""}
                  size="sm"
                  className="border-[var(--border-strong)]"
                />
                <span
                  title={displayName}
                  className="text-[15px] font-medium text-[var(--text-primary)] max-w-[150px] truncate"
                >
                  {displayName}
                </span>
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2.5 w-[220px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl p-1.5 z-40"
                >
                  <div className="px-3 py-2 border-b border-[var(--border-default)] mb-1">
                    <div className="text-[14.5px] font-medium text-[var(--text-primary)] truncate" title={displayName}>
                      {displayName}
                    </div>
                    <div className="font-mono-data text-xs text-[var(--text-muted)]">
                      {displayMeta}
                    </div>
                  </div>
                  {role === "student" ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate("/student/profile");
                      }}
                      className="flex items-center gap-2.5 w-full px-3 py-2 text-[14.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] rounded-lg"
                    >
                      <User className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                      Profile
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setAdminProfileOpen(true);
                      }}
                      className="flex items-center gap-2.5 w-full px-3 py-2 text-[14.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] rounded-lg"
                    >
                      <User className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                      Profile &amp; Photo
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-[14.5px] text-[var(--danger-text)] hover:bg-[var(--danger-bg)] rounded-lg"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.75} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Hamburger (< lg) */}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen((v) => !v);
                setNotifOpen(false);
                setUserMenuOpen(false);
              }}
              className="lg:hidden w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Menu className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Full-Width Slide-Down Navigation Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {allMobileItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-2 px-4 py-2 rounded-full text-[15px] font-medium border transition-colors ${
                        isActive
                          ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] border-[var(--brand-primary)]"
                          : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-default)] hover:text-[var(--text-primary)]"
                      }`
                    }
                  >
                    {Icon && <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />}
                    {item.label}
                  </NavLink>
                );
              })}
            </div>
            <div className="pt-3 border-t border-[var(--border-default)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  kind={isAdmin ? "admin" : "student"}
                  id={isAdmin ? user && user.Faculty_ID : user && user.Student_ID}
                  name={displayName}
                  hasPhoto={Boolean(user && user.has_photo)}
                  photoVersion={(user && user.photo_updated_at) || ""}
                  size="sm"
                  className="border-[var(--border-strong)]"
                />
                <div className="min-w-0">
                  <div className="text-[14.5px] font-medium text-[var(--text-primary)] truncate">{displayName}</div>
                  <div className="font-mono-data text-xs text-[var(--text-muted)]">{displayMeta}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAdminProfileOpen(true);
                    }}
                    className="inst-btn-secondary py-2 px-3 text-[13.5px]"
                  >
                    Photo
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inst-btn-danger py-2 px-4 text-[14.5px]"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-[1520px] mx-auto px-6 lg:px-10 py-8 space-y-7">
        {!hideHeader && title && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1
                title={title}
                className="font-serif-display text-[34px] sm:text-[36px] font-medium tracking-[-0.015em] leading-[1.15] text-[var(--text-primary)]"
              >
                {title}
              </h1>
              {subtitle && (
                <p className="mt-1.5 text-[15px] text-[var(--text-secondary)] max-w-[780px]">
                  {subtitle}
                </p>
              )}
            </div>
            {headerActions && <div className="shrink-0">{headerActions}</div>}
          </div>
        )}
        {children}
      </main>
      {isAdmin && (
        <AdminProfileModal
          open={adminProfileOpen}
          user={user}
          onClose={() => setAdminProfileOpen(false)}
        />
      )}
    </div>
  );
}
