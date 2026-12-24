import React, { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  Check,
  ClipboardCheck,
  FileText,
  FileUp,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";
import api, { clearSession, getStoredToken, getStoredUser } from "../api";

const STUDENT_NAV = [
  { to: "/student/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/student/jobs", label: "Jobs & Offers", icon: Briefcase },
  { to: "/student/resumes", label: "Resume Vault", icon: FileText },
  { to: "/student/profile", label: "Profile & Verification", icon: User },
  { to: "/student/reports", label: "Internship Reports", icon: FileUp },
];

const ADMIN_NAV = [
  { to: "/admin/dashboard", label: "Analytics Hub", icon: LayoutDashboard },
  { to: "/admin/verifications", label: "Verification Queue", icon: ShieldCheck },
  { to: "/admin/drives", label: "Manage Drives", icon: Briefcase },
  { to: "/admin/applications", label: "Applications", icon: ClipboardCheck },
  { to: "/admin/interviews", label: "Interview Allocator", icon: CalendarClock },
  { to: "/admin/students", label: "Talent Directory", icon: Users },
  { to: "/admin/companies", label: "Companies", icon: Building2 },
  { to: "/admin/reports", label: "Review Reports", icon: FileUp },
  { to: "/admin/broadcasts", label: "Broadcasts", icon: Megaphone },
];

function getInitials(name) {
  if (!name) return "ST";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function formatNotifTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

export default function Layout({ title, subtitle, requiredRole = "student", navItems, children }) {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef(null);
  const userRef = useRef(null);

  const token = getStoredToken();
  const { role, data: user } = getStoredUser();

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
    const handleClickOutside = (e) => {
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

  const items = navItems || (requiredRole === "admin" ? ADMIN_NAV : STUDENT_NAV);
  const displayName = (user && user.Name) || (role === "admin" ? "Coordinator" : "Student");
  const displayMeta =
    role === "student"
      ? (user && (user.USN || user.Dept)) || "Student"
      : (user && user.Dept) || "TPO Coordinator";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#DDE2E9]">
      <div className="h-[56px] px-4 flex items-center justify-between border-b border-[#DDE2E9]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-[6px] bg-[#1B365D] text-white flex items-center justify-center font-mono-data text-[11px] font-semibold shrink-0">
            RN
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[#111827] leading-tight truncate">
              RNSIT Placement
            </div>
            <div className="text-[11px] text-[#64748B] leading-tight truncate">
              Career Intelligence
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 text-[#475569] hover:text-[#111827]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
        <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          {role === "admin" ? "Administration" : "Student Portal"}
        </div>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `relative flex items-center gap-2.5 px-3 py-2 text-[13.5px] rounded-[6px] transition-colors ${
                  isActive
                    ? "bg-[#EEF2F6] text-[#1B365D] font-medium"
                    : "text-[#475569] hover:bg-[#F6F7F9] hover:text-[#111827]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r bg-[#1B365D]" />
                  )}
                  <Icon
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.75}
                    color={isActive ? "#1B365D" : "#475569"}
                  />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#DDE2E9]">
        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2.5 w-full px-3 py-2 text-[13.5px] text-[#991B1B] hover:bg-[#FEF2F2] rounded-[6px] transition-colors"
        >
          <LogOut className="w-4 h-4" strokeWidth={1.75} />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-[232px] shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[232px] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#111827]/30"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 lg:pl-[232px] min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-[56px] bg-white border-b border-[#DDE2E9] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-[6px] border border-[#DDE2E9] text-[#475569] hover:bg-[#EEF2F6]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <div className="min-w-0">
              <h1 className="text-[16px] lg:text-[18px] font-semibold tracking-[-0.01em] text-[#111827] truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11.5px] text-[#64748B] truncate leading-tight hidden sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setUserMenuOpen(false);
                }}
                className="relative p-2 rounded-[6px] border border-[#DDE2E9] bg-white text-[#475569] hover:bg-[#EEF2F6] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" strokeWidth={1.75} />
                {unreadCount > 0 && (
                  <span className="font-mono-data absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-[4px] bg-[#8C2D19] text-white text-[10px] font-semibold flex items-center justify-center">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-[320px] sm:w-[360px] bg-white border border-[#DDE2E9] rounded-[8px] z-40">
                  <div className="px-3.5 py-2.5 border-b border-[#DDE2E9] flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#111827]">Notifications</span>
                    <span className="font-mono-data text-[11px] text-[#64748B]">
                      {unreadCount} unread
                    </span>
                  </div>
                  <div className="max-h-[340px] overflow-y-auto divide-y divide-[#EEF2F6]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-[13px] text-[#64748B]">
                        No notifications recorded.
                      </div>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <div
                          key={n.Notification_ID}
                          className={`px-3.5 py-2.5 ${n.Is_Read ? "bg-white" : "bg-[#F8FAFC]"}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span className="badge-base badge-neutral text-[10px]">
                                  {n.Category}
                                </span>
                                <span className="font-mono-data text-[10.5px] text-[#64748B]">
                                  {formatNotifTime(n.Created_At)}
                                </span>
                              </div>
                              <div className="text-[13px] font-medium text-[#111827]">
                                {n.Title}
                              </div>
                              <p className="text-[12px] text-[#475569] mt-0.5 leading-snug">
                                {n.Message}
                              </p>
                            </div>
                            {!n.Is_Read && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n.Notification_ID)}
                                className="shrink-0 p-1 rounded-[4px] border border-[#DDE2E9] text-[#475569] hover:text-[#1B365D] hover:bg-[#EEF2F6]"
                                title="Mark as read"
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

            {/* User Menu */}
            <div className="relative" ref={userRef}>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-[6px] border border-[#DDE2E9] bg-white hover:bg-[#EEF2F6] transition-colors"
              >
                <div className="w-7 h-7 rounded-[4px] bg-[#1B365D] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {getInitials(displayName)}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-[12.5px] font-medium text-[#111827] max-w-[140px] truncate">
                    {displayName}
                  </div>
                  <div className="font-mono-data text-[10.5px] text-[#64748B]">
                    {displayMeta}
                  </div>
                </div>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-[200px] bg-white border border-[#DDE2E9] rounded-[8px] py-1 z-40">
                  {role === "student" && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate("/student/profile");
                      }}
                      className="flex items-center gap-2 w-full px-3 py-2 text-[13px] text-[#111827] hover:bg-[#F6F7F9]"
                    >
                      <User className="w-4 h-4 text-[#475569]" strokeWidth={1.75} />
                      Profile &amp; Verification
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center gap-2 w-full px-3 py-2 text-[13px] text-[#991B1B] hover:bg-[#FEF2F2]"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.75} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
