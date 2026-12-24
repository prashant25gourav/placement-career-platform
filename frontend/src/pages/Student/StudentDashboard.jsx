import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Calendar, CheckCircle2, AlertCircle } from "lucide-react";
import Layout from "../../components/Layout";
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

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    setLoading(true);
    Promise.all([
      api.getStudentProfile(studentId),
      api.getStudentReadiness(studentId),
      api.getStudentEligibility(studentId),
      api.getStudentApplications(studentId),
      api.getOffers(),
      api.getInterviews(),
      api.getNotifications(),
    ])
      .then(([profRes, readyRes, eligRes, appRes, offRes, intRes, notifRes]) => {
        if (!active) return;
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
      })
      .catch((err) => {
        if (active) setError(err.message || "Failed to load dashboard data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studentId]);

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

  const headerTitle = student
    ? `Placement Overview — ${student.Name} (${student.USN || student.Dept})`
    : "Placement Overview";

  return (
    <Layout
      title={headerTitle}
      subtitle="Verified academic record, readiness score, and placement activity summary"
      requiredRole="student"
    >
      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] text-[13px] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}

      {/* Academic & Tier Summary Strip */}
      {student && (
        <div className="inst-card px-4 py-3 mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
            <div>
              <span className="text-[#64748B] mr-1.5">Branch</span>
              <span className="font-medium text-[#111827]">{student.Dept}</span>
            </div>
            <div>
              <span className="text-[#64748B] mr-1.5">Batch</span>
              <span className="font-mono-data font-medium text-[#111827]">{student.Batch_Year || "—"}</span>
            </div>
            <div>
              <span className="text-[#64748B] mr-1.5">Verified CGPA</span>
              <span className="font-mono-data font-semibold text-[#111827]">
                {student.CGPA != null ? Number(student.CGPA).toFixed(2) : "—"}
              </span>
            </div>
            <div>
              <span className="text-[#64748B] mr-1.5">Active Backlogs</span>
              <span className="font-mono-data font-semibold text-[#111827]">
                {student.Active_Backlogs ?? 0}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-[#64748B]">Placement Tier:</span>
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
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Active Drives
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#111827] mt-1">
            {loading ? "—" : activeDrives.length}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Eligible Drives
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#166534] mt-1">
            {loading ? "—" : eligibleDrivesCount}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Applications Submitted
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#1B365D] mt-1">
            {loading ? "—" : applications.length}
          </div>
        </div>
        <div className="inst-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Approved Offers
          </div>
          <div className="font-mono-data text-[26px] font-semibold text-[#111827] mt-1">
            {loading ? "—" : approvedOffersCount}
          </div>
        </div>
      </div>

      {/* Readiness + Upcoming Interviews */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
        {/* Readiness Score */}
        <section className="lg:col-span-5 inst-card p-5">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Profile Readiness Score
              </h2>
              <p className="text-[12.5px] text-[#64748B] mt-0.5">
                {score === 100
                  ? "Profile complete and eligible to apply."
                  : `Profile Readiness: ${score}% — Complete pending sections below.`}
              </p>
            </div>
            <div className="font-mono-data text-[28px] font-semibold text-[#1B365D] leading-none">
              {score}%
            </div>
          </div>

          <div className="w-full h-2.5 bg-[#EEF2F6] border border-[#DDE2E9] rounded-[4px] overflow-hidden mb-4">
            <div
              className="h-full bg-[#1B365D] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>

          <div className="divide-y divide-[#EEF2F6]">
            {readinessRows.map((row) => {
              const complete = row.value >= row.max;
              return (
                <div key={row.label} className="py-2 flex items-center justify-between gap-3 text-[13px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {complete ? (
                      <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0" strokeWidth={1.75} />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-[#C5CED8] shrink-0" />
                    )}
                    <span className={complete ? "text-[#111827]" : "text-[#475569]"}>{row.label}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-data text-[12.5px] text-[#475569]">
                      {row.value}/{row.max}
                    </span>
                    {!complete && (
                      <button
                        type="button"
                        onClick={() => navigate(row.to)}
                        className="text-[12px] font-medium text-[#1B365D] hover:underline"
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
          <div className="px-5 py-4 border-b border-[#DDE2E9] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#1B365D]" strokeWidth={1.75} />
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Assigned Interview Slots
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate("/student/jobs")}
              className="text-[12.5px] font-medium text-[#1B365D] hover:underline inline-flex items-center gap-1"
            >
              View Applications <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
          <div className="overflow-x-auto flex-1">
            {interviews.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13.5px] text-[#64748B]">
                No interview slots are currently assigned.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Date &amp; Time
                    </th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Company &amp; Role
                    </th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Round / Panel
                    </th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Location / Link
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6] text-[13.5px]">
                  {interviews.map((sl) => {
                    const fmt = formatSlotTime(sl.Start_Time, sl.End_Time);
                    return (
                      <tr key={sl.Slot_ID} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono-data text-[12.5px] font-medium text-[#111827]">
                            {fmt.datePart}
                          </div>
                          <div className="font-mono-data text-[11.5px] text-[#64748B]">
                            {fmt.timePart}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#111827]">{sl.Company_Name}</div>
                          <div className="text-[12px] text-[#475569]">{sl.Role}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="badge-base badge-neutral mr-1.5">{sl.Round_Type}</span>
                          <span className="font-mono-data text-[12px] text-[#475569]">
                            {sl.Panel_Name}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[12.5px] text-[#475569]">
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
        <div className="px-5 py-3.5 border-b border-[#DDE2E9] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#111827]">Recent Alerts</h2>
          <span className="font-mono-data text-[11.5px] text-[#64748B]">
            {notifications.length} total
          </span>
        </div>
        <div className="divide-y divide-[#EEF2F6]">
          {notifications.length === 0 ? (
            <div className="px-5 py-6 text-[13.5px] text-[#64748B] text-center">
              No recent placement alerts.
            </div>
          ) : (
            notifications.slice(0, 5).map((n) => (
              <div key={n.Notification_ID} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="badge-base badge-neutral">{n.Category}</span>
                    <span className="text-[13.5px] font-medium text-[#111827] truncate">
                      {n.Title}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#475569] mt-0.5">{n.Message}</p>
                </div>
                <span className="font-mono-data text-[11.5px] text-[#64748B] shrink-0">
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
