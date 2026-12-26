import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Download, X } from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import TableSkeleton from "../../components/TableSkeleton";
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

  const loadAllQueues = useCallback(async (activeStatus = statusFilter) => {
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
  }, [statusFilter]);

  useEffect(() => {
    loadAllQueues(statusFilter);
  }, [loadAllQueues, statusFilter]);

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
      await loadAllQueues(statusFilter);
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
      <div className="border-b border-[var(--border-default)] mb-4 flex flex-wrap items-center justify-between gap-3">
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
                  ? "border-[var(--brand-terracotta)] text-[var(--brand-terracotta)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="pb-2 inline-flex p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[6px]">
          {["Pending", "Approved", "Rejected", "All"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-[13px] font-medium rounded-[4px] ${
                statusFilter === st
                  ? "bg-[var(--bg-surface)] text-[var(--brand-terracotta)] border border-[var(--border-default)]"
                  : "text-[var(--text-secondary)]"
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
              ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
              : "border-[var(--verified-border)] bg-[var(--verified-bg)] text-[var(--verified-text)]"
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
              <TableSkeleton rows={4} cols={5} />
            ) : academics.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">No academic verification requests for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Student</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">CGPA (Current → Proposed)</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Backlogs</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Status</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {academics.map((r) => (
                    <tr key={r.Request_ID} className="hover:bg-[var(--bg-elevated)]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{r.Student_Name}</div>
                        <div className="font-mono-data text-[13px] text-[var(--text-muted)]">
                          {r.USN} &middot; {r.Branch}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-data">
                        <span className="text-[var(--text-muted)]">{Number(r.Current_CGPA).toFixed(2)}</span>
                        <span className="mx-1.5 text-[var(--text-muted)]">→</span>
                        <strong className="text-[var(--brand-terracotta)]">{Number(r.Proposed_CGPA).toFixed(2)}</strong>
                      </td>
                      <td className="px-4 py-3 font-mono-data">
                        <span className="text-[var(--text-muted)]">{r.Current_Backlogs}</span>
                        <span className="mx-1.5 text-[var(--text-muted)]">→</span>
                        <strong className="text-[var(--text-primary)]">{r.Proposed_Backlogs}</strong>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(r.Status)}`}>{r.Status}</span>
                        {r.Admin_Remarks && (
                          <div className="text-[13px] text-[var(--text-muted)] mt-0.5 tracking-[0.03em]">{r.Admin_Remarks}</div>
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
                            className="inst-btn-secondary py-1.5 px-3 text-[14px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> Proof
                          </button>
                          {r.Status === "Pending" && (
                            <>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleDecision("academics", r.Request_ID, "Approved", "Verified against marksheet PDF.")}
                                className="inst-btn-primary py-1.5 px-3 text-[14px]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => setRejectModal({ type: "academics", id: r.Request_ID, label: `${r.Student_Name} (${r.USN})` })}
                                className="inst-btn-danger py-1.5 px-3 text-[14px]"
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
              <TableSkeleton rows={4} cols={4} />
            ) : resumes.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">No resumes for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Student &amp; Label</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Extracted Skills</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Status</th>
                    <th className="px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {resumes.map((r) => (
                    <tr key={r.Resume_ID} className="hover:bg-[var(--bg-elevated)]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{r.Label}</div>
                        <div className="font-mono-data text-[13px] text-[var(--text-muted)]">
                          {r.Student_Name} &middot; {r.USN} &middot; {r.Branch}
                        </div>
                        {r.is_outdated && (
                          <span className="badge-base badge-warning mt-1">Outdated Snapshot</span>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[320px]">
                        <div className="flex flex-wrap gap-1">
                          {(r.Parsed_Skills || []).slice(0, 8).map((s) => (
                            <span key={s} className="badge-base badge-neutral text-[13px] tracking-[0.03em]">{s}</span>
                          ))}
                          {(!r.Parsed_Skills || r.Parsed_Skills.length === 0) && (
                            <span className="text-[13px] text-[var(--text-muted)]">None extracted</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge-base ${statusBadge(r.Verification_Status)}`}>
                          {r.Verification_Status}
                        </span>
                        {r.Admin_Remarks && (
                          <div className="text-[13px] text-[var(--text-muted)] mt-0.5 tracking-[0.03em]">{r.Admin_Remarks}</div>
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
                            className="inst-btn-secondary py-1.5 px-3 text-[14px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> PDF
                          </button>
                          {r.Verification_Status === "Pending" && (
                            <>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleDecision("resumes", r.Resume_ID, "Verified", "Verified by TPO.")}
                                className="inst-btn-primary py-1.5 px-3 text-[14px]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> Verify
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => setRejectModal({ type: "resumes", id: r.Resume_ID, label: `${r.Label} (${r.USN})` })}
                                className="inst-btn-danger py-1.5 px-3 text-[14px]"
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
              <TableSkeleton rows={4} cols={5} />
            ) : offers.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">No direct offers for this filter.</div>
            ) : (
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                    <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Student</th>
                    <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Company &amp; Role</th>
                    <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Tier / Package</th>
                    <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Status</th>
                    <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {offers.map((o) => (
                    <tr key={o.Offer_ID} className="hover:bg-[var(--bg-elevated)]">
                      <td className="px-3 lg:px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{o.Student_Name}</div>
                        <div className="font-mono-data text-[13px] text-[var(--text-muted)]">{o.USN} &middot; {o.Branch}</div>
                      </td>
                      <td className="px-3 lg:px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{o.Company_Name}</div>
                        <div className="text-[13px] text-[var(--text-secondary)]">{o.Role} ({o.Offer_Type})</div>
                      </td>
                      <td className="px-3 lg:px-4 py-3 whitespace-nowrap">
                        <span className={`badge-base ${tierBadge(o.Placement_Tier)} mr-2`}>
                          {o.Placement_Tier}
                        </span>
                        <span className="font-mono-data text-[13px] text-[var(--text-primary)]">
                          {o.Package_LPA != null
                            ? `${Number(o.Package_LPA).toFixed(2)} LPA`
                            : o.Stipend_Monthly != null
                            ? `₹${Number(o.Stipend_Monthly).toLocaleString("en-IN")}/mo`
                            : "—"}
                        </span>
                      </td>
                      <td className="px-3 lg:px-4 py-3">
                        <span className={`badge-base ${statusBadge(o.Status)}`}>{o.Status}</span>
                        {o.Admin_Remarks && (
                          <div className="text-[13px] text-[var(--text-muted)] mt-0.5 tracking-[0.03em]">{o.Admin_Remarks}</div>
                        )}
                      </td>
                      <td className="px-3 lg:px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .downloadOfferLetter(o.Offer_ID, `offer_${o.Offer_ID}.pdf`)
                                .catch((err) => setBanner({ type: "error", message: err.message }))
                            }
                            className="inst-btn-secondary py-1.5 px-3 text-[14px]"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> Letter
                          </button>
                          {o.Status === "Pending" && (
                            <>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleDecision("offers", o.Offer_ID, "Approved", "Verified against offer letter PDF.")}
                                className="inst-btn-primary py-1.5 px-3 text-[14px]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => setRejectModal({ type: "offers", id: o.Offer_ID, label: `${o.Company_Name} (${o.USN})` })}
                                className="inst-btn-danger py-1.5 px-3 text-[14px]"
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
      <Modal
        open={Boolean(rejectModal)}
        onClose={() => setRejectModal(null)}
        title={rejectModal ? `Reject Submission — ${rejectModal.label}` : "Reject Submission"}
        maxWidth="max-w-[420px]"
        busy={processing}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!rejectRemarks.trim() || !rejectModal) return;
            handleDecision(rejectModal.type, rejectModal.id, "Rejected", rejectRemarks.trim());
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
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
            <button type="button" disabled={processing} onClick={() => setRejectModal(null)} className="inst-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={processing} className="inst-btn-danger">
              {processing ? "Submitting..." : "Confirm Rejection"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
