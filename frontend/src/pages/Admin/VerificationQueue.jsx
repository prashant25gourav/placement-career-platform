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
        message: `Record #${id} marked as ${decision}. Student notification and audit event dispatched.`,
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
      <div className="border-b border-[#DDE2E9] mb-4 flex flex-wrap items-center justify-between gap-3">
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
              className={`pb-3 text-[13.5px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                tab === t.id
                  ? "border-[#1B365D] text-[#1B365D]"
                  : "border-transparent text-[#64748B] hover:text-[#111827]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="pb-2 inline-flex p-0.5 bg-[#EEF2F6] border border-[#DDE2E9] rounded-[6px]">
          {["Pending", "Approved", "Rejected", "All"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-[12px] font-medium rounded-[4px] ${
                statusFilter === st
                  ? "bg-white text-[#1B365D] border border-[#DDE2E9]"
                  : "text-[#475569]"
              }`}
            >
              {st === "Approved" && tab === "resumes" ? "Verified" : st}
            </button>
          ))}
        </div>
      </div>

      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-start justify-between gap-3 ${
            banner.type === "error"
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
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
              <div className="p-8 text-center text-[13px] text-[#64748B]">Loading academic requests...</div>
            ) : academics.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#64748B]">No academic verification requests for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead>
                  <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Student</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">CGPA (Current -&gt; Proposed)</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Backlogs</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Status</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {academics.map((r) => (
                    <tr key={r.Request_ID} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111827]">{r.Student_Name}</div>
                        <div className="font-mono-data text-[12px] text-[#64748B]">
                          {r.USN} &middot; {r.Branch}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-data">
                        <span className="text-[#64748B]">{Number(r.Current_CGPA).toFixed(2)}</span>
                        <span className="mx-1.5 text-[#94A3B8]">-&gt;</span>
                        <strong className="text-[#1B365D]">{Number(r.Proposed_CGPA).toFixed(2)}</strong>
                      </td>
                      <td className="px-4 py-3 font-mono-data">
                        <span className="text-[#64748B]">{r.Current_Backlogs}</span>
                        <span className="mx-1.5 text-[#94A3B8]">-&gt;</span>
                        <strong className="text-[#111827]">{r.Proposed_Backlogs}</strong>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(r.Status)}`}>{r.Status}</span>
                        {r.Admin_Remarks && (
                          <div className="text-[11.5px] text-[#64748B] mt-0.5">{r.Admin_Remarks}</div>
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
              <div className="p-8 text-center text-[13px] text-[#64748B]">Loading resumes...</div>
            ) : resumes.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#64748B]">No resumes for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead>
                  <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Student &amp; Label</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Extracted Skills</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Status</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {resumes.map((r) => (
                    <tr key={r.Resume_ID} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111827]">{r.Label}</div>
                        <div className="font-mono-data text-[12px] text-[#64748B]">
                          {r.Student_Name} &middot; {r.USN} &middot; {r.Branch}
                        </div>
                        {r.is_outdated && (
                          <span className="badge-base badge-warning mt-1">Outdated Snapshot</span>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[320px]">
                        <div className="flex flex-wrap gap-1">
                          {(r.Parsed_Skills || []).slice(0, 8).map((s) => (
                            <span key={s} className="badge-base badge-neutral text-[10.5px]">{s}</span>
                          ))}
                          {(!r.Parsed_Skills || r.Parsed_Skills.length === 0) && (
                            <span className="text-[12px] text-[#64748B]">None extracted</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(r.Verification_Status)}`}>
                          {r.Verification_Status}
                        </span>
                        {r.Admin_Remarks && (
                          <div className="text-[11.5px] text-[#64748B] mt-0.5">{r.Admin_Remarks}</div>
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
              <div className="p-8 text-center text-[13px] text-[#64748B]">Loading direct offers...</div>
            ) : offers.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#64748B]">No direct offers for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead>
                  <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Student</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Company &amp; Role</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Tier / Package</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Status</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {offers.map((o) => (
                    <tr key={o.Offer_ID} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111827]">{o.Student_Name}</div>
                        <div className="font-mono-data text-[12px] text-[#64748B]">{o.USN} &middot; {o.Branch}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111827]">{o.Company_Name}</div>
                        <div className="text-[12px] text-[#475569]">{o.Role} ({o.Offer_Type})</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`badge-base ${tierBadge(o.Placement_Tier)} mr-2`}>
                          {o.Placement_Tier}
                        </span>
                        <span className="font-mono-data text-[12.5px] text-[#111827]">
                          {o.Package_LPA != null
                            ? `${Number(o.Package_LPA).toFixed(2)} LPA`
                            : o.Stipend_Monthly != null
                            ? `INR ${Number(o.Stipend_Monthly).toLocaleString("en-IN")}/mo`
                            : "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(o.Status)}`}>{o.Status}</span>
                        {o.Admin_Remarks && (
                          <div className="text-[11.5px] text-[#64748B] mt-0.5">{o.Admin_Remarks}</div>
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
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div className="inst-card w-full max-w-[420px] p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DDE2E9] mb-4">
              <h3 className="text-[15px] font-semibold text-[#111827]">
                Reject Submission — {rejectModal.label}
              </h3>
              <button type="button" onClick={() => setRejectModal(null)}>
                <X className="w-4 h-4 text-[#64748B]" strokeWidth={1.75} />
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
                <label className="block text-[11.5px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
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
