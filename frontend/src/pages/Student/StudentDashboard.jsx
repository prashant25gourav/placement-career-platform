import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Calendar, CheckCircle2, AlertCircle, X } from "lucide-react";
import Layout from "../../components/Layout";
import TableSkeleton from "../../components/TableSkeleton";
import api, { getStoredUser } from "../../api";

function tierBadgeClass(tier) {
  switch (tier) {
    case "Super Dream":
      return "tier-super-dream";
    case "Dream":
      return "tier-dream";
    case "Standard":
      return "tier-standard";
    default:
      return "tier-internship";
  }
}

function formatSlotTime(startIso, endIso) {
  if (!startIso) return "—";
  const s = new Date(startIso);
  const e = endIso ? new Date(endIso) : null;
  if (Number.isNaN(s.getTime())) return String(startIso);
  const datePart = s.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const t1 = s.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  const t2 = e && !Number.isNaN(e.getTime())
    ? e.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })
    : "";
  return { datePart, timePart: t2 ? `${t1} - ${t2}` : t1 };
}

export default function StudentDashboard() {
  const navigate = useNavigate();
  const { data: cachedStudent } = getStoredUser();
  const studentId = cachedStudent && cachedStudent.Student_ID;

  const [student, setStudent] = useState(cachedStudent);
  const [readiness, setReadiness] = useState(null);
  const [eligList, setEligList] = useState([]);
  const [applications, setApplications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError("");
    setLoadFailed(false);
    try {
      const [profRes, readyRes, eligRes, appRes, offRes, intRes, notifRes] = await Promise.all([
        api.getStudentProfile(studentId),
        api.getStudentReadiness(studentId),
        api.getStudentEligibility(studentId),
        api.getStudentApplications(studentId),
        api.getOffers(),
        api.getInterviews(),
        api.getNotifications(),
      ]);
      if (profRes.data) {
        setStudent(profRes.data);
        localStorage.setItem("student", JSON.stringify(profRes.data));
      }
      setReadiness(readyRes.data || null);
      setEligList(eligRes.data || []);
      setApplications(appRes.data || []);
      setOffers(offRes.data || []);
      setInterviews(intRes.data || []);
      setNotifications((notifRes.data && notifRes.data.notifications) || []);
    } catch (err) {
      setLoadFailed(true);
      setError(err.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const activeDrives = eligList.filter((d) => d.Drive_Status !== "Closed");
  const eligibleDrivesCount = activeDrives.filter((d) => d.Is_Eligible === true).length;
  const approvedOffersCount =
    applications.filter((a) => a.Status === "Selected").length +
    offers.filter((o) => o.Status === "Approved").length;

  const score = readiness ? readiness.score : 0;
  const breakdown = (readiness && readiness.breakdown) || {};

  const readinessRows = [
    { label: "Basic Profile Details", value: breakdown.profile || 0, max: 20, to: "/student/profile" },
    { label: "Verified Academic Record", value: breakdown.academics_verified || 0, max: 25, to: "/student/profile" },
    { label: "Verified Resume in Vault", value: breakdown.resume_verified || 0, max: 30, to: "/student/resumes" },
    { label: "GitHub & LinkedIn Links", value: breakdown.links || 0, max: 15, to: "/student/profile" },
    { label: "Technical Skills Listed", value: breakdown.skills || 0, max: 10, to: "/student/profile" },
  ];

  const headerTitle = "Placement Overview";

  return (
    <Layout
      title={headerTitle}
      subtitle="Verified academic record, readiness score, and placement activity summary"
      requiredRole="student"
    >
      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5] text-[14px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadDashboard}
              className="inst-btn-secondary py-1 px-2.5 text-xs"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="p-1 text-[#FCA5A5] hover:text-[#F5F4EF]"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Academic & Tier Summary Strip */}
      {student && (
        <div className="inst-card px-4 py-3 mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]">
            <div>
              <span className="text-[#95938A] mr-1.5">Student</span>
              <span className="font-medium text-[#F5F4EF]">{student.Name}</span>
              {student.USN && (
                <span className="font-mono-data text-xs text-[#B4B2A8] ml-1.5">({student.USN})</span>
              )}
            </div>
            <div>
              <span className="text-[#95938A] mr-1.5">Branch</span>
              <span className="font-medium text-[#F5F4EF]">{student.Dept}</span>
            </div>
            <div>
              <span className="text-[#95938A] mr-1.5">Batch</span>
              <span className="font-mono-data font-medium text-[#F5F4EF]">{student.Batch_Year || "—"}</span>
            </div>
            <div>
              <span className="text-[#95938A] mr-1.5">Verified CGPA</span>
              <span className="font-mono-data font-semibold text-[#F5F4EF]">
                {student.CGPA != null ? Number(student.CGPA).toFixed(2) : "—"}
              </span>
            </div>
            <div>
              <span className="text-[#95938A] mr-1.5">Active Backlogs</span>
              <span className="font-mono-data font-semibold text-[#F5F4EF]">
                {student.Active_Backlogs ?? 0}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-[#95938A]">Placement Tier:</span>
            <span
              className={`badge-base ${
                student.Highest_Offer_Tier && student.Highest_Offer_Tier !== "None"
                  ? tierBadgeClass(student.Highest_Offer_Tier)
                  : "badge-neutral"
              }`}
            >
              {student.Highest_Offer_Tier && student.Highest_Offer_Tier !== "None"
                ? student.Highest_Offer_Tier
                : "Unplaced"}
            </span>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="inst-card p-4">
          <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
            Active Drives
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#F5F4EF] mt-1">
            {loading || loadFailed ? "—" : activeDrives.length}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
            Eligible Drives
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#86EFAC] mt-1">
            {loading || loadFailed ? "—" : eligibleDrivesCount}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
            Applications Submitted
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#D97757] mt-1">
            {loading || loadFailed ? "—" : applications.length}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
            Approved Offers
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#F5F4EF] mt-1">
            {loading || loadFailed ? "—" : approvedOffersCount}
          </div>
        </div>
      </div>

      {/* Readiness + Upcoming Interviews */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
        {/* Readiness Score */}
        <section className="lg:col-span-5 inst-card p-5">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                Profile Readiness Score
              </h2>
              <p className="text-xs text-[#95938A] mt-0.5">
                {score === 100
                  ? "Profile complete and eligible to apply."
                  : `Profile Readiness: ${score}% — Complete pending sections below.`}
              </p>
            </div>
            <div className="font-mono-data text-[28px] font-semibold text-[#D97757] leading-none">
              {score}%
            </div>
          </div>

          <div className="w-full h-2.5 bg-[#262624] border border-[#2E2E2B] rounded-[4px] overflow-hidden mb-4">
            <div
              className="h-full bg-[#D97757] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>

          <div className="divide-y divide-[#2E2E2B]">
            {readinessRows.map((row) => {
              const complete = row.value >= row.max;
              return (
                <div key={row.label} className="py-2 flex items-center justify-between gap-3 text-[14px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {complete ? (
                      <CheckCircle2 className="w-4 h-4 text-[#86EFAC] shrink-0" strokeWidth={1.75} />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-[#3F3F3B] shrink-0" />
                    )}
                    <span className={complete ? "text-[#F5F4EF]" : "text-[#B4B2A8]"}>{row.label}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-data text-xs text-[#B4B2A8]">
                      {row.value}/{row.max}
                    </span>
                    {!complete && (
                      <button
                        type="button"
                        onClick={() => navigate(row.to)}
                        className="text-[12px] font-medium text-[#D97757] hover:underline"
                      >
                        Update
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Upcoming Interviews */}
        <section className="lg:col-span-7 inst-card flex flex-col">
          <div className="px-5 py-4 border-b border-[#2E2E2B] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#D97757]" strokeWidth={1.75} />
              <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                Assigned Interview Slots
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate("/student/jobs")}
              className="text-xs font-medium text-[#D97757] hover:underline inline-flex items-center gap-1"
            >
              View Applications <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
          <div className="overflow-x-auto flex-1">
            {loading ? (
              <TableSkeleton rows={3} cols={4} />
            ) : interviews.length === 0 ? (
              <div className="px-5 py-10 text-center text-[14px] text-[#95938A]">
                No interview slots are currently assigned.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Date &amp; Time
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Company &amp; Role
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Round / Panel
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Location / Link
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E2E2B] text-[14px]">
                  {interviews.map((sl) => {
                    const fmt = formatSlotTime(sl.Start_Time, sl.End_Time);
                    return (
                      <tr key={sl.Slot_ID} className="hover:bg-[#262624]">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono-data text-xs font-medium text-[#F5F4EF]">
                            {fmt.datePart}
                          </div>
                          <div className="font-mono-data text-xs text-[#95938A] tracking-[0.03em]">
                            {fmt.timePart}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#F5F4EF]">{sl.Company_Name}</div>
                          <div className="text-[12px] text-[#B4B2A8]">{sl.Role}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="badge-base badge-neutral mr-1.5">{sl.Round_Type}</span>
                          <span className="font-mono-data text-[12px] text-[#B4B2A8]">
                            {sl.Panel_Name}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#B4B2A8]">
                          {sl.Location_Or_Link || "Placement Cell"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Recent Notifications */}
      <section className="inst-card">
        <div className="px-5 py-3.5 border-b border-[#2E2E2B] flex items-center justify-between">
          <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">Recent Alerts</h2>
          <span className="font-mono-data text-xs text-[#95938A] tracking-[0.03em]">
            {notifications.length} total
          </span>
        </div>
        <div className="divide-y divide-[#2E2E2B]">
          {notifications.length === 0 ? (
            <div className="px-5 py-6 text-[14px] text-[#95938A] text-center">
              No recent placement alerts.
            </div>
          ) : (
            notifications.slice(0, 5).map((n) => (
              <div key={n.Notification_ID} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="badge-base badge-neutral">{n.Category}</span>
                    <span title={n.Title} className="text-[14px] font-medium text-[#F5F4EF] truncate">
                      {n.Title}
                    </span>
                  </div>
                  <p className="text-xs text-[#B4B2A8] mt-0.5">{n.Message}</p>
                </div>
                <span className="font-mono-data text-xs text-[#95938A] shrink-0 tracking-[0.03em]">
                  {n.Created_At ? new Date(n.Created_At).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </Layout>
  );
}
