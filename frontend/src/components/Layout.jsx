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
  { to: "/admin/dashboard", label: "Placement Analytics", icon: LayoutDashboard },
  { to: "/admin/verifications", label: "Verification Queue", icon: ShieldCheck },
  { to: "/admin/drives", label: "Manage Drives", icon: Briefcase },
  { to: "/admin/applications", label: "Applications", icon: ClipboardCheck },
  { to: "/admin/interviews", label: "Interview Allocator", icon: CalendarClock },
  { to: "/admin/students", label: "Talent Directory", icon: Users },
  { to: "/admin/companies", label: "Companies", icon: Building2 },
  { to: "/admin/reports", label: "Review Reports", icon: FileUp },
  { to: "/admin/broadcasts", label: "Broadcasts", icon: Megaphone },
  { to: "/admin/admins", label: "Manage Admins", icon: User },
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
  const displayName = (user && user.Name) || (role === "admin" ? "Admin" : "Student");
  const displayMeta =
    role === "student"
      ? (user && (user.USN || user.Dept)) || "Student"
      : (user && user.Dept) || "Admin";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#191918] border-r border-[#2E2E2B]">
      <div className="h-[64px] px-4 flex items-center justify-between border-b border-[#2E2E2B]">
        <div className="min-w-0">
          <div className="font-serif-display text-[15.5px] font-medium text-[#F5F4EF] leading-tight truncate">
            RNS Institute of Technology
          </div>
          <div className="text-xs text-[#95938A] leading-tight truncate tracking-[0.03em]">
            Placement &amp; Career Platform
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 text-[#B4B2A8] hover:text-[#F5F4EF]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
        <div className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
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
                `relative flex items-center gap-2.5 px-3 py-2 text-[14px] rounded-[6px] transition-colors ${
                  isActive
                    ? "bg-[#262624] text-[#F5F4EF] font-medium"
                    : "text-[#B4B2A8] hover:bg-[#262624] hover:text-[#F5F4EF]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#D97757]" />
                  )}
                  <Icon
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.75}
                    color={isActive ? "#D97757" : "#95938A"}
                  />
                  <span className="truncate" title={item.label}>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#2E2E2B]">
        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2.5 w-full px-3 py-2 text-[14px] text-[#FCA5A5] hover:bg-[rgba(239,68,68,0.12)] rounded-[6px] transition-colors"
        >
          <LogOut className="w-4 h-4" strokeWidth={1.75} />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#141413] text-[#F5F4EF] flex">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-[232px] shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[232px] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/55"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 lg:pl-[232px] min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-[64px] bg-[#191918] border-b border-[#2E2E2B] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-[6px] border border-[#2E2E2B] text-[#B4B2A8] hover:bg-[#262624]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <div className="min-w-0">
              <h1 title={title} className="font-serif-display text-[28px] lg:text-[30px] font-medium tracking-[-0.015em] text-[#F5F4EF] truncate leading-[1.15]">
                {title}
              </h1>
              {subtitle && (
                <p title={subtitle} className="text-[12px] text-[#95938A] truncate leading-tight hidden sm:block">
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
                className="relative p-2 rounded-[6px] border border-[#2E2E2B] bg-[#1F1F1D] text-[#B4B2A8] hover:bg-[#262624] hover:text-[#F5F4EF] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" strokeWidth={1.75} />
                {unreadCount > 0 && (
                  <span className="font-mono-data absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-[4px] bg-[#D97757] text-[#141413] text-xs font-semibold flex items-center justify-center tracking-[0.03em]">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed left-3 right-3 top-[68px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-[360px] bg-[#1F1F1D] border border-[#2E2E2B] rounded-[8px] z-40">
                  <div className="px-3.5 py-2.5 border-b border-[#2E2E2B] flex items-center justify-between">
                    <span className="text-[14px] font-semibold text-[#F5F4EF]">Notifications</span>
                    <span className="font-mono-data text-xs text-[#95938A] tracking-[0.03em]">
                      {unreadCount} unread
                    </span>
                  </div>
                  <div className="max-h-[340px] overflow-y-auto divide-y divide-[#2E2E2B]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-[14px] text-[#95938A]">
                        No notifications recorded.
                      </div>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <div
                          key={n.Notification_ID}
                          className={`px-3.5 py-2.5 ${n.Is_Read ? "bg-[#1F1F1D]" : "bg-[#262624]"}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span className="badge-base badge-neutral text-xs tracking-[0.03em]">
                                  {n.Category}
                                </span>
                                <span className="font-mono-data text-xs text-[#95938A] tracking-[0.03em]">
                                  {formatNotifTime(n.Created_At)}
                                </span>
                              </div>
                              <div className="text-[14px] font-medium text-[#F5F4EF]">
                                {n.Title}
                              </div>
                              <p className="text-xs text-[#B4B2A8] mt-0.5 leading-snug">
                                {n.Message}
                              </p>
                            </div>
                            {!n.Is_Read && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n.Notification_ID)}
                                className="shrink-0 p-1 rounded-[4px] border border-[#3F3F3B] text-[#B4B2A8] hover:text-[#F5F4EF] hover:bg-[#2E2E2B]"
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
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-[6px] border border-[#2E2E2B] bg-[#1F1F1D] hover:bg-[#262624] transition-colors"
              >
                <div className="w-7 h-7 rounded-[4px] bg-[#262624] border border-[#3F3F3B] text-[#F5F4EF] text-xs font-semibold flex items-center justify-center shrink-0 tracking-[0.03em]">
                  {getInitials(displayName)}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div title={displayName} className="text-[14px] font-medium text-[#F5F4EF] max-w-[140px] truncate">
                    {displayName}
                  </div>
                  <div className="font-mono-data text-xs text-[#95938A] tracking-[0.03em]">
                    {displayMeta}
                  </div>
                </div>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-[205px] bg-[#1F1F1D] border border-[#2E2E2B] rounded-[8px] py-1 z-40">
                  {role === "student" && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate("/student/profile");
                      }}
                      className="flex items-center gap-2 w-full px-3 py-2 text-[14px] text-[#F5F4EF] hover:bg-[#262624]"
                    >
                      <User className="w-4 h-4 text-[#B4B2A8]" strokeWidth={1.75} />
                      Profile &amp; Verification
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center gap-2 w-full px-3 py-2 text-[14px] text-[#FCA5A5] hover:bg-[rgba(239,68,68,0.12)]"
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
