import React, { useEffect, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Download, X } from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";

function statusBadge(status) {
  if (status === "Approved" || status === "Verified") return "badge-verified";
  if (status === "Rejected") return "badge-danger";
  return "badge-warning";
}

function tierBadge(tier) {
  if (tier === "Super Dream") return "tier-super-dream";
  if (tier === "Dream") return "tier-dream";
  if (tier === "Standard") return "tier-standard";
  return "tier-internship";
}

export default function VerificationQueue() {
  const [tab, setTab] = useState("academics"); // academics | resumes | offers
  const [statusFilter, setStatusFilter] = useState("Pending");

  const [academics, setAcademics] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  // Reject remarks modal
  const [rejectModal, setRejectModal] = useState(null); // { type, id, label }
  const [rejectRemarks, setRejectRemarks] = useState("");
  const [processing, setProcessing] = useState(false);

  const loadTab = async (activeTab = tab, activeStatus = statusFilter) => {
    setLoading(true);
    try {
      const [acadRes, resRes, offRes] = await Promise.all([
        api.adminListAcademicVerifications(activeStatus),
        api.adminListResumes(
          activeStatus === "Approved" ? "Verified" : activeStatus
        ),
        api.getOffers(activeStatus),
      ]);
      setAcademics(acadRes.data || []);
      setResumes(resRes.data || []);
      setOffers(offRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load verification queue." });
    } finally {
      setLoading(false);
    }
    void activeTab;
  };

  useEffect(() => {
    loadTab(tab, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleDecision = async (type, id, decision, remarks = "") => {
    setProcessing(true);
    setBanner(null);
    try {
      if (type === "academics") {
        await api.adminReviewAcademicVerification(id, { status: decision, remarks });
      } else if (type === "resumes") {
        await api.adminReviewResume(id, { status: decision, remarks });
      } else {
        await api.adminReviewOffer(id, { status: decision, remarks });
      }
      setRejectModal(null);
      setRejectRemarks("");
      setBanner({
        type: "success",
        message: `Submission marked as ${decision}. Student notification and audit event dispatched.`,
      });
      await loadTab(tab, statusFilter);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Layout
      title="Verification Queue"
      subtitle="Review academic changes, uploaded PDF resumes, and student-reported direct offers"
      requiredRole="admin"
    >
      {/* Tabs + Status Filter */}
      <div className="border-b border-[#2E2E2B] mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-6 overflow-x-auto">
          {[
            { id: "academics", label: `Academics (${academics.length})` },
            { id: "resumes", label: `Resumes (${resumes.length})` },
            { id: "offers", label: `Direct Offers (${offers.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`pb-3 text-[14px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                tab === t.id
                  ? "border-[#D97757] text-[#D97757]"
                  : "border-transparent text-[#95938A] hover:text-[#F5F4EF]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="pb-2 inline-flex p-0.5 bg-[#262624] border border-[#2E2E2B] rounded-[6px]">
          {["Pending", "Approved", "Rejected", "All"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-[12px] font-medium rounded-[4px] ${
                statusFilter === st
                  ? "bg-[#1F1F1D] text-[#D97757] border border-[#2E2E2B]"
                  : "text-[#B4B2A8]"
              }`}
            >
              {st === "Approved" && tab === "resumes" ? "Verified" : st}
            </button>
          ))}
        </div>
      </div>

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
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* TAB 1: ACADEMICS */}
      {tab === "academics" && (
        <div className="inst-card overflow-hidden">
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">Loading academic requests...</div>
            ) : academics.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">No academic verification requests for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Student</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">CGPA (Current → Proposed)</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Backlogs</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Status</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E2E2B]">
                  {academics.map((r) => (
                    <tr key={r.Request_ID} className="hover:bg-[#262624]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#F5F4EF]">{r.Student_Name}</div>
                        <div className="font-mono-data text-[12px] text-[#95938A]">
                          {r.USN} &middot; {r.Branch}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-data">
                        <span className="text-[#95938A]">{Number(r.Current_CGPA).toFixed(2)}</span>
                        <span className="mx-1.5 text-[#95938A]">→</span>
                        <strong className="text-[#D97757]">{Number(r.Proposed_CGPA).toFixed(2)}</strong>
                      </td>
                      <td className="px-4 py-3 font-mono-data">
                        <span className="text-[#95938A]">{r.Current_Backlogs}</span>
                        <span className="mx-1.5 text-[#95938A]">→</span>
                        <strong className="text-[#F5F4EF]">{r.Proposed_Backlogs}</strong>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(r.Status)}`}>{r.Status}</span>
                        {r.Admin_Remarks && (
                          <div className="text-xs text-[#95938A] mt-0.5 tracking-[0.03em]">{r.Admin_Remarks}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .downloadAcademicProof(r.Request_ID, `proof_${r.Request_ID}.pdf`)
                                .catch((err) => setBanner({ type: "error", message: err.message }))
                            }
                            className="inst-btn-secondary py-1 px-2.5 text-[12px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> Proof
                          </button>
                          {r.Status === "Pending" && (
                            <>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleDecision("academics", r.Request_ID, "Approved", "Verified against marksheet PDF.")}
                                className="inst-btn-primary py-1 px-2.5 text-[12px]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => setRejectModal({ type: "academics", id: r.Request_ID, label: `${r.Student_Name} (${r.USN})` })}
                                className="inst-btn-danger py-1 px-2.5 text-[12px]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: RESUMES */}
      {tab === "resumes" && (
        <div className="inst-card overflow-hidden">
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">Loading resumes...</div>
            ) : resumes.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">No resumes for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Student &amp; Label</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Extracted Skills</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Status</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E2E2B]">
                  {resumes.map((r) => (
                    <tr key={r.Resume_ID} className="hover:bg-[#262624]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#F5F4EF]">{r.Label}</div>
                        <div className="font-mono-data text-[12px] text-[#95938A]">
                          {r.Student_Name} &middot; {r.USN} &middot; {r.Branch}
                        </div>
                        {r.is_outdated && (
                          <span className="badge-base badge-warning mt-1">Outdated Snapshot</span>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[320px]">
                        <div className="flex flex-wrap gap-1">
                          {(r.Parsed_Skills || []).slice(0, 8).map((s) => (
                            <span key={s} className="badge-base badge-neutral text-xs tracking-[0.03em]">{s}</span>
                          ))}
                          {(!r.Parsed_Skills || r.Parsed_Skills.length === 0) && (
                            <span className="text-[12px] text-[#95938A]">None extracted</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(r.Verification_Status)}`}>
                          {r.Verification_Status}
                        </span>
                        {r.Admin_Remarks && (
                          <div className="text-xs text-[#95938A] mt-0.5 tracking-[0.03em]">{r.Admin_Remarks}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .downloadVaultResume(r.Student_ID, r.Resume_ID, `${r.Label}.pdf`)
                                .catch((err) => setBanner({ type: "error", message: err.message }))
                            }
                            className="inst-btn-secondary py-1 px-2.5 text-[12px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> PDF
                          </button>
                          {r.Verification_Status === "Pending" && (
                            <>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleDecision("resumes", r.Resume_ID, "Verified", "Verified by TPO.")}
                                className="inst-btn-primary py-1 px-2.5 text-[12px]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> Verify
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => setRejectModal({ type: "resumes", id: r.Resume_ID, label: `${r.Label} (${r.USN})` })}
                                className="inst-btn-danger py-1 px-2.5 text-[12px]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DIRECT OFFERS */}
      {tab === "offers" && (
        <div className="inst-card overflow-hidden">
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">Loading direct offers...</div>
            ) : offers.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[#95938A]">No direct offers for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Student</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Company &amp; Role</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Tier / Package</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Status</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E2E2B]">
                  {offers.map((o) => (
                    <tr key={o.Offer_ID} className="hover:bg-[#262624]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#F5F4EF]">{o.Student_Name}</div>
                        <div className="font-mono-data text-[12px] text-[#95938A]">{o.USN} &middot; {o.Branch}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#F5F4EF]">{o.Company_Name}</div>
                        <div className="text-[12px] text-[#B4B2A8]">{o.Role} ({o.Offer_Type})</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`badge-base ${tierBadge(o.Placement_Tier)} mr-2`}>
                          {o.Placement_Tier}
                        </span>
                        <span className="font-mono-data text-xs text-[#F5F4EF]">
                          {o.Package_LPA != null
                            ? `${Number(o.Package_LPA).toFixed(2)} LPA`
                            : o.Stipend_Monthly != null
                            ? `₹${Number(o.Stipend_Monthly).toLocaleString("en-IN")}/mo`
                            : "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(o.Status)}`}>{o.Status}</span>
                        {o.Admin_Remarks && (
                          <div className="text-xs text-[#95938A] mt-0.5 tracking-[0.03em]">{o.Admin_Remarks}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .downloadOfferLetter(o.Offer_ID, `offer_${o.Offer_ID}.pdf`)
                                .catch((err) => setBanner({ type: "error", message: err.message }))
                            }
                            className="inst-btn-secondary py-1 px-2.5 text-[12px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> Letter
                          </button>
                          {o.Status === "Pending" && (
                            <>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleDecision("offers", o.Offer_ID, "Approved", "Verified against offer letter PDF.")}
                                className="inst-btn-primary py-1 px-2.5 text-[12px]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => setRejectModal({ type: "offers", id: o.Offer_ID, label: `${o.Company_Name} (${o.USN})` })}
                                className="inst-btn-danger py-1 px-2.5 text-[12px]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Reject Modal (mandatory remarks) */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="inst-card w-full max-w-[420px] max-h-[calc(100vh-2rem)] overflow-y-auto p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#2E2E2B] mb-4">
              <h3 className="font-serif-display text-[20px] font-medium leading-[1.25] text-[#F5F4EF]">
                Reject Submission — {rejectModal.label}
              </h3>
              <button type="button" onClick={() => setRejectModal(null)}>
                <X className="w-4 h-4 text-[#95938A]" strokeWidth={1.75} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!rejectRemarks.trim()) return;
                handleDecision(rejectModal.type, rejectModal.id, "Rejected", rejectRemarks.trim());
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">
                  Rejection Reason (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectRemarks}
                  onChange={(e) => setRejectRemarks(e.target.value)}
                  placeholder="Provide specific reason visible to the student..."
                  className="inst-input resize-y"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRejectModal(null)} className="inst-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={processing} className="inst-btn-danger">
                  {processing ? "Submitting..." : "Confirm Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
