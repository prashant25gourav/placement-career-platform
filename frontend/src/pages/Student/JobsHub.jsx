import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Search,
  X,
} from "lucide-react";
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

function statusBadgeClass(status) {
  if (status === "Selected" || status === "Approved" || status === "Verified") return "badge-verified";
  if (status === "Rejected") return "badge-danger";
  if (status === "Interview" || status === "Pending") return "badge-warning";
  return "badge-neutral";
}

function classifyPreviewTier(offerType, lpa) {
  if (offerType === "Internship") return "Internship";
  const val = Number(lpa);
  if (!Number.isFinite(val) || lpa === "") return "Standard";
  if (val < 6) return "Standard";
  if (val <= 12) return "Dream";
  return "Super Dream";
}

function MatchRing({ score }) {
  const pct = Math.min(100, Math.max(0, Number(score || 0)));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return (
    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
      <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#2E2E2B" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={pct >= 75 ? "#86EFAC" : "#D97757"}
          strokeWidth="6"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="butt"
        />
      </svg>
      <span className="font-mono-data absolute text-[12px] font-semibold text-[#F5F4EF]">
        {Math.round(pct)}%
      </span>
    </div>
  );
}

const PIPELINE_STAGES = ["Applied", "Interview", "Selected"];

export default function JobsHub() {
  const { data: student } = getStoredUser();
  const studentId = student && student.Student_ID;

  const [activeTab, setActiveTab] = useState("opportunities");
  const [eligFilter, setEligFilter] = useState("all"); // all | eligible | ineligible
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [drives, setDrives] = useState([]);
  const [applications, setApplications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedResumeByDrive, setSelectedResumeByDrive] = useState({});
  const [skillGaps, setSkillGaps] = useState({});
  const [expandedDriveId, setExpandedDriveId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState(null);
  const [banner, setBanner] = useState(null); // { type: "error" | "success", message }

  // Direct offer modal state
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offerForm, setOfferForm] = useState({
    company_name: "",
    role: "",
    offer_type: "Full-Time",
    package_lpa: "",
    stipend_monthly: "",
    offer_letter_pdf: null,
  });
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const loadAll = async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const [eligRes, appRes, offRes, resRes] = await Promise.all([
        api.getStudentEligibility(studentId),
        api.getStudentApplications(studentId),
        api.getOffers(),
        api.getStudentResumes(studentId),
      ]);
      setDrives(eligRes.data || []);
      setApplications(appRes.data || []);
      setOffers(offRes.data || []);
      setResumes(resRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load jobs data." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const verifiedResumes = useMemo(
    () => resumes.filter((r) => r.Verification_Status === "Verified"),
    [resumes]
  );

  const defaultVerifiedResumeId = useMemo(() => {
    const def = verifiedResumes.find((r) => r.Is_Default);
    return (def && def.Resume_ID) || (verifiedResumes[0] && verifiedResumes[0].Resume_ID) || "";
  }, [verifiedResumes]);

  const appliedDriveIds = useMemo(
    () => new Set(applications.map((a) => a.Internship_ID)),
    [applications]
  );

  const activeDrives = useMemo(
    () => drives.filter((d) => d.Drive_Status !== "Closed"),
    [drives]
  );
  const eligibleCount = useMemo(
    () => activeDrives.filter((d) => d.Is_Eligible === true).length,
    [activeDrives]
  );
  const nonEligibleCount = activeDrives.length - eligibleCount;
  const onCampusOffers = useMemo(
    () => applications.filter((a) => a.Status === "Selected"),
    [applications]
  );
  const totalApprovedOffers =
    onCampusOffers.length + offers.filter((o) => o.Status === "Approved").length;

  const filteredDrives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeDrives.filter((d) => {
      if (eligFilter === "eligible" && !d.Is_Eligible) return false;
      if (eligFilter === "ineligible" && d.Is_Eligible) return false;
      if (typeFilter !== "all" && d.Job_Type !== typeFilter) return false;
      if (
        q &&
        !`${d.Company_Name} ${d.Role} ${d.Required_Skills || ""} ${d.Placement_Tier || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeDrives, eligFilter, typeFilter, search]);

  const toggleSkillGap = async (driveId) => {
    if (expandedDriveId === driveId) {
      setExpandedDriveId(null);
      return;
    }
    setExpandedDriveId(driveId);
    if (skillGaps[driveId]) return;
    try {
      const res = await api.getDriveSkillGap(driveId, studentId);
      setSkillGaps((prev) => ({ ...prev, [driveId]: res.data }));
    } catch (err) {
      setSkillGaps((prev) => ({ ...prev, [driveId]: { error: err.message } }));
    }
  };

  const handleApply = async (drive) => {
    setBanner(null);
    setApplyingId(drive.Internship_ID);
    const chosenResumeId =
      selectedResumeByDrive[drive.Internship_ID] !== undefined
        ? selectedResumeByDrive[drive.Internship_ID]
        : defaultVerifiedResumeId;

    try {
      const payload = {
        student_id: studentId,
        internship_id: drive.Internship_ID,
      };
      if (chosenResumeId) payload.resume_id = Number(chosenResumeId);
      const res = await api.applyInternship(payload);
      const match = res.data && res.data.match_score;
      setBanner({
        type: "success",
        message: `Application submitted for ${drive.Company_Name} — ${drive.Role}${
          match != null ? ` (Skill Match: ${match}%)` : ""
        }.`,
      });
      await loadAll();
    } catch (err) {
      // Display exact 403 / 409 backend messages verbatim
      setBanner({
        type: "error",
        message: `HTTP ${err.status || "Error"}: ${err.message}`,
      });
    } finally {
      setApplyingId(null);
    }
  };

  const handleOfferSubmit = async (e) => {
    e.preventDefault();
    if (!offerForm.offer_letter_pdf) {
      setBanner({ type: "error", message: "Please attach the offer letter PDF." });
      return;
    }
    setSubmittingOffer(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("company_name", offerForm.company_name);
      fd.append("role", offerForm.role);
      fd.append("offer_type", offerForm.offer_type);
      if (offerForm.offer_type === "Full-Time" && offerForm.package_lpa !== "") {
        fd.append("package_lpa", offerForm.package_lpa);
      }
      if (offerForm.offer_type === "Internship" && offerForm.stipend_monthly !== "") {
        fd.append("stipend_monthly", offerForm.stipend_monthly);
      }
      fd.append("offer_letter_pdf", offerForm.offer_letter_pdf);

      await api.submitDirectOffer(fd);
      setOfferModalOpen(false);
      setOfferForm({
        company_name: "",
        role: "",
        offer_type: "Full-Time",
        package_lpa: "",
        stipend_monthly: "",
        offer_letter_pdf: null,
      });
      setBanner({
        type: "success",
        message: "Direct offer submitted for TPO verification.",
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSubmittingOffer(false);
    }
  };

  const previewTier = classifyPreviewTier(offerForm.offer_type, offerForm.package_lpa);

  return (
    <Layout
      title="Jobs & Offers"
      subtitle="Recruitment drives, eligibility evaluation, skill match analysis, and offer tracking"
      requiredRole="student"
    >
      {/* Tabs */}
      <div className="border-b border-[#2E2E2B] mb-5 flex items-center gap-6 overflow-x-auto">
        {[
          { id: "opportunities", label: `Opportunities (${activeDrives.length})` },
          { id: "applications", label: `Applications (${applications.length})` },
          { id: "offers", label: `Offers (${onCampusOffers.length + offers.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setBanner(null);
            }}
            className={`pb-3 text-[14px] font-medium whitespace-nowrap border-b-2 transition-colors ${
              activeTab === tab.id
                ? "border-[#D97757] text-[#D97757]"
                : "border-transparent text-[#95938A] hover:text-[#F5F4EF]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[14px] flex items-start justify-between gap-3 ${
            banner.type === "error"
              ? "border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5]"
              : "border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.12)] text-[#86EFAC]"
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            )}
            <span>{banner.message}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss message">
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* TAB 1: OPPORTUNITIES */}
      {activeTab === "opportunities" && (
        <div>
          {/* Overall Summary KPI Panel */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
            {[
              { label: "Total Active", value: activeDrives.length, cls: "text-[#F5F4EF]" },
              { label: "Eligible", value: eligibleCount, cls: "text-[#86EFAC]" },
              { label: "Non-Eligible", value: nonEligibleCount, cls: "text-[#FCA5A5]" },
              { label: "Applications", value: applications.length, cls: "text-[#D97757]" },
              { label: "Approved Offers", value: totalApprovedOffers, cls: "text-[#F5F4EF]" },
            ].map((k) => (
              <div key={k.label} className="inst-card px-3.5 py-3">
                <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                  {k.label}
                </div>
                <div className={`font-mono-data text-[20px] font-semibold mt-0.5 ${k.cls}`}>
                  {k.value}
                </div>
              </div>
            ))}
          </div>

          {verifiedResumes.length === 0 && (
            <div className="mb-4 px-3.5 py-2.5 rounded-[6px] border border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.12)] text-[#FCD34D] text-[14px] flex flex-wrap items-center justify-between gap-2">
              <span>
                No verified resume found in your vault. A verified resume is required before submitting applications.
              </span>
              <Link to="/student/resumes" className="font-semibold underline whitespace-nowrap">
                Open Resume Vault
              </Link>
            </div>
          )}

          {/* Filters */}
          <div className="inst-card p-3 mb-4 flex flex-wrap items-center gap-3">
            <div className="inline-flex p-0.5 bg-[#262624] border border-[#2E2E2B] rounded-[6px]">
              {[
                { id: "all", label: "All" },
                { id: "eligible", label: "Eligible" },
                { id: "ineligible", label: "Non-Eligible" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEligFilter(opt.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-[4px] ${
                    eligFilter === opt.id
                      ? "bg-[#1F1F1D] text-[#D97757] border border-[#2E2E2B]"
                      : "text-[#B4B2A8]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="inst-input w-auto py-1.5 text-[14px]"
            >
              <option value="all">All Types</option>
              <option value="Full-Time">Full-Time</option>
              <option value="Internship">Internship</option>
              <option value="Both">Both</option>
            </select>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#95938A] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, role, skill, or tier..."
                className="inst-input pl-9 py-1.5 text-[14px]"
              />
            </div>
          </div>

          {/* Drive List */}
          {loading ? (
            <div className="inst-card p-8 text-center text-[14px] text-[#95938A]">
              Loading recruitment drives...
            </div>
          ) : filteredDrives.length === 0 ? (
            <div className="inst-card p-8 text-center text-[14px] text-[#95938A]">
              No active drives match your current filters.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDrives.map((drive) => {
                const alreadyApplied = appliedDriveIds.has(drive.Internship_ID);
                const isExpanded = expandedDriveId === drive.Internship_ID;
                const gap = skillGaps[drive.Internship_ID];
                const compText =
                  drive.Package_LPA != null
                    ? `${Number(drive.Package_LPA).toFixed(2)} LPA`
                    : drive.Stipend != null
                    ? `₹${Number(drive.Stipend).toLocaleString("en-IN")}/mo`
                    : "Not Disclosed";

                return (
                  <div key={drive.Internship_ID} className="inst-card overflow-hidden">
                    <div className="p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-[15px] font-semibold text-[#F5F4EF]">
                            {drive.Company_Name}
                          </span>
                          <span className="text-[#95938A]">/</span>
                          <span className="text-[14px] font-medium text-[#D97757]">
                            {drive.Role}
                          </span>
                          <span className={`badge-base ${tierBadgeClass(drive.Placement_Tier)}`}>
                            {drive.Placement_Tier || drive.Job_Type}
                          </span>
                          <span
                            className={`badge-base ${
                              drive.Is_Eligible ? "badge-verified" : "badge-danger"
                            }`}
                          >
                            {drive.Is_Eligible ? "Eligible" : "Ineligible"}
                          </span>
                          {alreadyApplied && (
                            <span className="badge-base badge-neutral">Applied</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#B4B2A8] mt-2">
                          <span>
                            Compensation:{" "}
                            <strong className="font-mono-data text-[#F5F4EF]">{compText}</strong>
                          </span>
                          <span>
                            Min CGPA:{" "}
                            <strong className="font-mono-data text-[#F5F4EF]">
                              {Number(drive.Min_CGPA || 0).toFixed(2)}
                            </strong>
                          </span>
                          <span>
                            Max Backlogs:{" "}
                            <strong className="font-mono-data text-[#F5F4EF]">
                              {drive.Max_Backlogs ?? 0}
                            </strong>
                          </span>
                          <span>
                            Branches:{" "}
                            <strong className="font-mono-data text-[#F5F4EF]">
                              {drive.Allowed_Branches || "ALL"}
                            </strong>
                          </span>
                          {drive.Deadline && (
                            <span>
                              Deadline:{" "}
                              <strong className="font-mono-data text-[#F5F4EF]">
                                {String(drive.Deadline).slice(0, 10)}
                              </strong>
                            </span>
                          )}
                        </div>

                        {!drive.Is_Eligible && Array.isArray(drive.Reasons) && drive.Reasons.length > 0 && (
                          <div className="mt-2.5 px-3 py-2 rounded-[6px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5] text-xs">
                            <div className="font-semibold mb-0.5">Eligibility Block Reasons:</div>
                            <ul className="list-disc list-inside space-y-0.5">
                              {drive.Reasons.map((reason, idx) => (
                                <li key={idx}>{reason}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0 lg:min-w-[230px]">
                        {verifiedResumes.length > 0 && !alreadyApplied && (
                          <select
                            value={
                              selectedResumeByDrive[drive.Internship_ID] !== undefined
                                ? selectedResumeByDrive[drive.Internship_ID]
                                : defaultVerifiedResumeId
                            }
                            onChange={(e) =>
                              setSelectedResumeByDrive((prev) => ({
                                ...prev,
                                [drive.Internship_ID]: e.target.value,
                              }))
                            }
                            className="inst-input py-1.5 text-xs"
                          >
                            {verifiedResumes.map((r) => (
                              <option key={r.Resume_ID} value={r.Resume_ID}>
                                {r.Label} (Verified)
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="flex items-center gap-2 w-full justify-end">
                          <button
                            type="button"
                            onClick={() => toggleSkillGap(drive.Internship_ID)}
                            className="inst-btn-secondary py-1.5 px-3 text-xs"
                          >
                            Skill Match
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleApply(drive)}
                            disabled={applyingId === drive.Internship_ID}
                            className={`py-1.5 px-3.5 text-xs ${
                              alreadyApplied ? "inst-btn-secondary" : "inst-btn-primary"
                            }`}
                          >
                            {applyingId === drive.Internship_ID
                              ? "Submitting..."
                              : alreadyApplied
                              ? "Re-check / Apply"
                              : "Apply"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Inline Skill Match & Missing Requirements */}
                    {isExpanded && (
                      <div className="border-t border-[#2E2E2B] bg-[#141413] px-4 py-3.5">
                        <div className="text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] mb-2.5">
                          Skill Match &amp; Missing Requirements
                        </div>
                        {!gap ? (
                          <div className="text-[14px] text-[#95938A]">Calculating skill match...</div>
                        ) : gap.error ? (
                          <div className="text-[14px] text-[#FCA5A5]">{gap.error}</div>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                            <MatchRing score={gap.match_score} />
                            <div className="flex-1 space-y-2">
                              <div>
                                <span className="text-xs font-medium text-[#B4B2A8] mr-2 tracking-[0.03em]">
                                  Matched Skills:
                                </span>
                                {gap.matched_skills && gap.matched_skills.length > 0 ? (
                                  <span className="inline-flex flex-wrap gap-1.5">
                                    {gap.matched_skills.map((s) => (
                                      <span key={s} className="badge-base badge-verified">
                                        {s}
                                      </span>
                                    ))}
                                  </span>
                                ) : (
                                  <span className="text-xs text-[#95938A]">None matched yet</span>
                                )}
                              </div>
                              <div>
                                <span className="text-xs font-medium text-[#B4B2A8] mr-2 tracking-[0.03em]">
                                  Missing Requirements:
                                </span>
                                {gap.missing_skills && gap.missing_skills.length > 0 ? (
                                  <span className="inline-flex flex-wrap gap-1.5">
                                    {gap.missing_skills.map((s) => (
                                      <span key={s} className="badge-base badge-warning">
                                        {s}
                                      </span>
                                    ))}
                                  </span>
                                ) : (
                                  <span className="text-xs text-[#86EFAC]">
                                    All listed requirements covered
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: APPLICATIONS */}
      {activeTab === "applications" && (
        <div className="inst-card overflow-hidden">
          <div className="overflow-x-auto">
            {applications.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">
                No applications submitted yet. Browse the Opportunities tab to apply.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Company &amp; Role
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Tier
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Resume Used
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">
                      Match
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">
                      Stage Progress
                    </th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">
                      Applied On
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E2E2B] text-[14px]">
                  {applications.map((app) => {
                    const isRejected = app.Status === "Rejected";
                    const curIdx = PIPELINE_STAGES.indexOf(app.Status);
                    return (
                      <tr key={app.App_ID} className="hover:bg-[#262624]">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#F5F4EF]">{app.Company_Name}</div>
                          <div className="text-[12px] text-[#B4B2A8]">{app.Role}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`badge-base ${tierBadgeClass(app.Placement_Tier)}`}>
                            {app.Placement_Tier || app.Job_Type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#B4B2A8]">
                          {app.Resume_Label || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-data text-[14px] font-medium text-[#F5F4EF]">
                          {app.Resume_Match_Score != null
                            ? `${Math.round(Number(app.Resume_Match_Score))}%`
                            : "—"}
                        </td>
                        <td className="px-4 py-3">
                          {isRejected ? (
                            <span className="badge-base badge-danger">Rejected</span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              {PIPELINE_STAGES.map((st, idx) => {
                                const done = curIdx >= idx;
                                return (
                                  <React.Fragment key={st}>
                                    <span
                                      className={`badge-base ${
                                        done
                                          ? st === "Selected"
                                            ? "badge-verified"
                                            : "tier-super-dream"
                                          : "badge-neutral opacity-50"
                                      }`}
                                    >
                                      {st === "Interview" ? "Shortlisted" : st}
                                    </span>
                                    {idx < PIPELINE_STAGES.length - 1 && (
                                      <span className="text-[#95938A] text-xs tracking-[0.03em]">→</span>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-data text-xs text-[#95938A] whitespace-nowrap">
                          {app.Apply_Date ? String(app.Apply_Date).slice(0, 10) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OFFERS */}
      {activeTab === "offers" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                On-Campus &amp; Direct Offers
              </h2>
              <p className="text-xs text-[#95938A]">
                Report external/off-campus offers with PDF proof for TPO verification and tier tracking.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOfferModalOpen(true)}
              className="inst-btn-primary shrink-0"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              Report Direct Offer
            </button>
          </div>

          {/* On-Campus Selected Offers */}
          <div className="inst-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#2E2E2B] bg-[#262624]">
              <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                On-Campus Selected Offers ({onCampusOffers.length})
              </h3>
            </div>
            {onCampusOffers.length === 0 ? (
              <div className="p-6 text-[14px] text-[#95938A] text-center">
                No on-campus selected offers recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                    <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Company</th>
                    <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Role</th>
                    <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Tier</th>
                    <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Package</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E2E2B] text-[14px]">
                  {onCampusOffers.map((o) => (
                    <tr key={o.App_ID}>
                      <td className="px-4 py-3 font-medium text-[#F5F4EF]">{o.Company_Name}</td>
                      <td className="px-4 py-3 text-[#B4B2A8]">{o.Role}</td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${tierBadgeClass(o.Placement_Tier)}`}>
                          {o.Placement_Tier}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-[#F5F4EF]">
                        {o.Package_LPA != null ? `${Number(o.Package_LPA).toFixed(2)} LPA` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>

          {/* Direct / Off-Campus Offers */}
          <div className="inst-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#2E2E2B] bg-[#262624]">
              <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                Reported Direct / Off-Campus Offers ({offers.length})
              </h3>
            </div>
            {offers.length === 0 ? (
              <div className="p-6 text-[14px] text-[#95938A] text-center">
                No direct or off-campus offers reported.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                      <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Company &amp; Role</th>
                      <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Type / Tier</th>
                      <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Compensation</th>
                      <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">TPO Status</th>
                      <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Letter</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2E2E2B] text-[14px]">
                    {offers.map((off) => (
                      <tr key={off.Offer_ID}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#F5F4EF]">{off.Company_Name}</div>
                          <div className="text-[12px] text-[#B4B2A8]">{off.Role}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="text-xs text-[#B4B2A8] mr-2">{off.Offer_Type}</span>
                          <span className={`badge-base ${tierBadgeClass(off.Placement_Tier)}`}>
                            {off.Placement_Tier}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-data text-[#F5F4EF]">
                          {off.Package_LPA != null
                            ? `${Number(off.Package_LPA).toFixed(2)} LPA`
                            : off.Stipend_Monthly != null
                            ? `₹${Number(off.Stipend_Monthly).toLocaleString("en-IN")}/mo`
                            : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`badge-base ${statusBadgeClass(off.Status)}`}>
                            {off.Status}
                          </span>
                          {off.Admin_Remarks && (
                            <div className="text-xs text-[#95938A] mt-0.5 tracking-[0.03em]">
                              {off.Admin_Remarks}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .downloadOfferLetter(off.Offer_ID, `offer_${off.Offer_ID}.pdf`)
                                .catch((err) => setBanner({ type: "error", message: err.message }))
                            }
                            className="inst-btn-secondary py-1 px-2.5 text-[12px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                            PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report Direct Offer Modal */}
      {offerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="inst-card w-full max-w-[480px] max-h-[calc(100vh-2rem)] overflow-y-auto p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#2E2E2B] mb-4">
              <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">Report Direct Offer</h3>
              <button
                type="button"
                onClick={() => setOfferModalOpen(false)}
                className="p-1 text-[#95938A] hover:text-[#F5F4EF]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <form onSubmit={handleOfferSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  value={offerForm.company_name}
                  onChange={(e) => setOfferForm({ ...offerForm, company_name: e.target.value })}
                  className="inst-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Role Title
                </label>
                <input
                  type="text"
                  required
                  value={offerForm.role}
                  onChange={(e) => setOfferForm({ ...offerForm, role: e.target.value })}
                  className="inst-input"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                    Offer Type
                  </label>
                  <select
                    value={offerForm.offer_type}
                    onChange={(e) => setOfferForm({ ...offerForm, offer_type: e.target.value })}
                    className="inst-input"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Internship">Internship</option>
                  </select>
                </div>
                {offerForm.offer_type === "Full-Time" ? (
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                      Package (LPA)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      required
                      value={offerForm.package_lpa}
                      onChange={(e) => setOfferForm({ ...offerForm, package_lpa: e.target.value })}
                      className="inst-input font-mono-data"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                      Stipend / Month (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={offerForm.stipend_monthly}
                      onChange={(e) => setOfferForm({ ...offerForm, stipend_monthly: e.target.value })}
                      className="inst-input font-mono-data"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-xs px-3 py-2 bg-[#141413] border border-[#2E2E2B] rounded-[6px]">
                <span className="text-[#B4B2A8]">Classified Placement Tier</span>
                <span className={`badge-base ${tierBadgeClass(previewTier)}`}>{previewTier}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Offer Letter PDF
                </label>
                <input
                  type="file"
                  accept=".pdf"
                  required
                  onChange={(e) =>
                    setOfferForm({ ...offerForm, offer_letter_pdf: e.target.files[0] || null })
                  }
                  className="inst-input text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOfferModalOpen(false)}
                  className="inst-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingOffer} className="inst-btn-primary">
                  {submittingOffer ? "Submitting..." : "Submit for Verification"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
