import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Edit3, Plus, RefreshCw, Trash2, Users, X } from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";
import { ALLOWED_BRANCHES } from "../../constants/branches";

function tierBadge(tier) {
  if (tier === "Super Dream") return "tier-super-dream";
  if (tier === "Dream") return "tier-dream";
  if (tier === "Standard") return "tier-standard";
  return "tier-internship";
}

function previewTier(jobType, lpa) {
  if (jobType === "Internship") return "Internship";
  const val = Number(lpa);
  if (!Number.isFinite(val) || lpa === "" || lpa === null) return "Standard";
  if (val < 6) return "Standard";
  if (val <= 12) return "Dream";
  return "Super Dream";
}

const EMPTY_FORM = {
  company_id: "",
  role: "",
  job_type: "Full-Time",
  package_lpa: "",
  stipend: "",
  duration: "",
  required_skills: "",
  min_cgpa: "7.0",
  max_backlogs: "0",
  allowed_branches: "ALL",
  drive_date: "",
  deadline: "",
  status: "Open",
  description: "",
};

export default function ManageDrives() {
  const [drives, setDrives] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Eligibility inspector modal
  const [inspectorDrive, setInspectorDrive] = useState(null);
  const [inspectorData, setInspectorData] = useState(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorFilter, setInspectorFilter] = useState("all"); // all | eligible | ineligible

  const loadData = async () => {
    setLoading(true);
    try {
      const [drRes, coRes] = await Promise.all([api.getInternships(), api.getCompanies()]);
      setDrives(drRes.data || []);
      setCompanies(coRes.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, company_id: companies[0] ? String(companies[0].Company_ID) : "" });
    setModalOpen(true);
  };

  const openEdit = (d) => {
    setEditingId(d.Internship_ID);
    setForm({
      company_id: String(d.Company_ID || ""),
      role: d.Role || "",
      job_type: d.Job_Type || "Internship",
      package_lpa: d.Package_LPA != null ? String(d.Package_LPA) : "",
      stipend: d.Stipend != null ? String(d.Stipend) : "",
      duration: d.Duration || "",
      required_skills: d.Required_Skills || "",
      min_cgpa: d.Min_CGPA != null ? String(d.Min_CGPA) : "0",
      max_backlogs: d.Max_Backlogs != null ? String(d.Max_Backlogs) : "0",
      allowed_branches: d.Allowed_Branches || "ALL",
      drive_date: d.Drive_Date ? String(d.Drive_Date).slice(0, 10) : "",
      deadline: d.Deadline ? String(d.Deadline).slice(0, 10) : "",
      status: d.Status || "Open",
      description: d.Description || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        ...form,
        company_id: Number(form.company_id),
        package_lpa: form.package_lpa !== "" ? Number(form.package_lpa) : null,
        stipend: form.stipend !== "" ? Number(form.stipend) : null,
        min_cgpa: Number(form.min_cgpa || 0),
        max_backlogs: Number(form.max_backlogs || 0),
      };
      if (editingId) {
        const res = await api.updateInternship(editingId, payload);
        const s = res.data && res.data.eligibility_summary;
        setBanner({
          type: "success",
          message: `Drive updated (${res.data.placement_tier}). Re-evaluated ${s ? `${s.eligible_count} eligible / ${s.ineligible_count} ineligible` : "eligibility"}.`,
        });
      } else {
        const res = await api.addInternship(payload);
        const s = res.data && res.data.eligibility_summary;
        setBanner({
          type: "success",
          message: `Drive created (${res.data.placement_tier}). Evaluated ${s ? `${s.eligible_count} eligible / ${s.ineligible_count} ineligible` : "eligibility"}.`,
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      await api.deleteInternship(deleteTarget.Internship_ID);
      setBanner({ type: "success", message: "Drive and its eligibility records deleted." });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const openInspector = async (drive, recompute = false) => {
    setInspectorDrive(drive);
    setInspectorLoading(true);
    setInspectorFilter("all");
    try {
      const res = await api.getDriveEligibility(drive.Internship_ID, recompute);
      setInspectorData(res.data || null);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      setInspectorDrive(null);
    } finally {
      setInspectorLoading(false);
    }
  };

  const inspectorStudents = ((inspectorData && inspectorData.students) || []).filter((s) => {
    if (inspectorFilter === "eligible") return s.Is_Eligible;
    if (inspectorFilter === "ineligible") return !s.Is_Eligible;
    return true;
  });

  const computedTier = previewTier(form.job_type, form.package_lpa);

  return (
    <Layout
      title="Manage Drives"
      subtitle="Create and edit recruitment drives with automated tier classification and eligibility checks"
      requiredRole="admin"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-[14px] text-[var(--text-secondary)]">
          Showing <strong className="font-mono-data text-[var(--text-primary)]">{drives.length}</strong> drive(s)
        </div>
        <button type="button" onClick={openCreate} className="inst-btn-primary">
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          New Drive
        </button>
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

      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : drives.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">No drives posted yet.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                  <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Company &amp; Role</th>
                  <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Tier / Comp</th>
                  <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Criteria</th>
                  <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] whitespace-nowrap">Status</th>
                  <th className="px-3 lg:px-4 py-2.5 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)] text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {drives.map((d) => (
                  <tr key={d.Internship_ID} className="hover:bg-[var(--bg-elevated)]">
                    <td className="px-3 lg:px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">{d.Company_Name}</div>
                      <div className="text-[13px] text-[var(--text-secondary)]">{d.Role}</div>
                    </td>
                    <td className="px-3 lg:px-4 py-3 whitespace-nowrap">
                      <span className={`badge-base ${tierBadge(d.Placement_Tier)} mr-2`}>
                        {d.Placement_Tier}
                      </span>
                      <span className="font-mono-data text-[13px] text-[var(--text-primary)]">
                        {d.Package_LPA != null
                          ? `${Number(d.Package_LPA).toFixed(2)} LPA`
                          : d.Stipend != null
                          ? `₹${Number(d.Stipend).toLocaleString("en-IN")}/mo`
                          : "—"}
                      </span>
                    </td>
                    <td className="px-3 lg:px-4 py-3 font-mono-data text-[13px] text-[var(--text-secondary)]">
                      CGPA &gt;= {Number(d.Min_CGPA || 0).toFixed(2)} &middot; BL &lt;= {d.Max_Backlogs ?? 0} &middot; {d.Allowed_Branches || "ALL"}
                    </td>
                    <td className="px-3 lg:px-4 py-3">
                      <span className={`badge-base ${d.Status === "Open" ? "badge-verified" : "badge-neutral"}`}>
                        {d.Status}
                      </span>
                    </td>
                    <td className="px-3 lg:px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openInspector(d, false)}
                          className="inst-btn-secondary py-1.5 px-3 text-[14px]"
                        >
                          <Users className="w-3.5 h-3.5" strokeWidth={1.75} /> Eligibility
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(d)}
                          className="inst-btn-secondary py-1 px-2 text-[13px]"
                          title="Edit drive"
                        >
                          <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(d)}
                          className="inst-btn-danger py-1 px-2 text-[13px]"
                          title="Delete drive"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit Recruitment Drive" : "Create Recruitment Drive"}
        maxWidth="max-w-[620px]"
        busy={saving}
      >
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Company</label>
                  <select
                    required
                    disabled={Boolean(editingId)}
                    value={form.company_id}
                    onChange={(e) => setForm({ ...form, company_id: e.target.value })}
                    className="inst-input"
                  >
                    <option value="">Select company...</option>
                    {companies.map((c) => (
                      <option key={c.Company_ID} value={c.Company_ID}>{c.Company_Name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Role Title</label>
                  <input
                    type="text"
                    required
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="inst-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Job Type</label>
                  <select
                    value={form.job_type}
                    onChange={(e) => setForm({ ...form, job_type: e.target.value })}
                    className="inst-input"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Internship">Internship</option>
                    <option value="Both">Both</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Package (LPA)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={form.package_lpa}
                    onChange={(e) => setForm({ ...form, package_lpa: e.target.value })}
                    placeholder="e.g., 10.5"
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Stipend / Mo</label>
                  <input
                    type="number"
                    min="0"
                    value={form.stipend}
                    onChange={(e) => setForm({ ...form, stipend: e.target.value })}
                    placeholder="e.g., 35000"
                    className="inst-input font-mono-data"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between px-3 py-2 bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-[6px] text-[13px]">
                <span className="text-[var(--text-secondary)]">Auto-Classified Placement Tier</span>
                <span className={`badge-base ${tierBadge(computedTier)}`}>{computedTier}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Min CGPA</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={form.min_cgpa}
                    onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Max Backlogs</label>
                  <input
                    type="number"
                    min="0"
                    value={form.max_backlogs}
                    onChange={(e) => setForm({ ...form, max_backlogs: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="inst-input"
                  >
                    <option value="Open">Open</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1.5">
                    Allowed Branches
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(() => {
                      const curRaw = (form.allowed_branches || "ALL").toUpperCase();
                      const isAll = !curRaw || curRaw === "ALL";
                      const selectedSet = new Set(
                        isAll ? [] : curRaw.split(",").map((x) => x.trim()).filter(Boolean)
                      );
                      const toggleBranch = (branch) => {
                        const next = new Set(selectedSet);
                        if (next.has(branch)) next.delete(branch);
                        else next.add(branch);
                        const ordered = ALLOWED_BRANCHES.filter((b) => next.has(b));
                        setForm({
                          ...form,
                          allowed_branches: ordered.length === 0 ? "ALL" : ordered.join(","),
                        });
                      };
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, allowed_branches: "ALL" })}
                            className={`px-2.5 py-1 text-[13px] font-medium rounded-[6px] border ${
                              isAll
                                ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] border-[var(--brand-primary)]"
                                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-default)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            ALL
                          </button>
                          {ALLOWED_BRANCHES.map((b) => {
                            const active = selectedSet.has(b);
                            return (
                              <button
                                key={b}
                                type="button"
                                onClick={() => toggleBranch(b)}
                                className={`px-2.5 py-1 text-[13px] font-medium rounded-[6px] border ${
                                  active
                                    ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] border-[var(--brand-primary)]"
                                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-default)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                {b}
                              </button>
                            );
                          })}
                        </>
                      );
                    })()}
                  </div>
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
                    Duration (optional)
                  </label>
                  <input
                    type="text"
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    placeholder="6 Months"
                    className="inst-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
                  Required Skills (comma-separated)
                </label>
                <input
                  type="text"
                  value={form.required_skills}
                  onChange={(e) => setForm({ ...form, required_skills: e.target.value })}
                  placeholder="Python, SQL, REST API, Docker"
                  className="inst-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Drive Date</label>
                  <input
                    type="date"
                    value={form.drive_date}
                    onChange={(e) => setForm({ ...form, drive_date: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Deadline</label>
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    className="inst-input font-mono-data"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="inst-input resize-y"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" disabled={saving} onClick={() => setModalOpen(false)} className="inst-btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="inst-btn-primary">
                  {saving ? "Saving & Evaluating..." : editingId ? "Save & Recompute Eligibility" : "Create & Evaluate"}
                </button>
              </div>
            </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Recruitment Drive"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.Company_Name} — ${deleteTarget.Role}"? All computed eligibility records for this drive will also be removed.`
            : ""
        }
        confirmLabel="Delete Drive"
        busy={deleting}
      />

      <Modal
        open={Boolean(inspectorDrive)}
        onClose={() => setInspectorDrive(null)}
        title={
          inspectorDrive
            ? `Eligibility Inspector — ${inspectorDrive.Company_Name} / ${inspectorDrive.Role}`
            : "Eligibility Inspector"
        }
        subtitle={
          inspectorDrive
            ? `Tier: ${inspectorDrive.Placement_Tier} · Min CGPA: ${Number(inspectorDrive.Min_CGPA || 0).toFixed(2)} · Max BL: ${inspectorDrive.Max_Backlogs ?? 0} · Branches: ${inspectorDrive.Allowed_Branches || "ALL"}`
            : undefined
        }
        maxWidth="max-w-[900px]"
        busy={inspectorLoading}
        noBodyPadding
        headerRight={
          inspectorDrive && (
            <button
              type="button"
              disabled={inspectorLoading}
              onClick={() => openInspector(inspectorDrive, true)}
              className="inst-btn-secondary py-1.5 px-3 text-[14px]"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} /> Recompute
            </button>
          )
        }
      >
            <div className="px-5 py-3 bg-[var(--bg-canvas)] border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[13px]">
                <span className="badge-base badge-verified font-mono-data">
                  {inspectorData ? inspectorData.eligible_count : 0} Eligible
                </span>
                <span className="badge-base badge-danger font-mono-data">
                  {inspectorData ? inspectorData.ineligible_count : 0} Ineligible
                </span>
              </div>
              <div className="inline-flex p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[6px]">
                {["all", "eligible", "ineligible"].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setInspectorFilter(f)}
                    className={`px-2.5 py-1 text-[13px] font-medium rounded-[4px] capitalize ${
                      inspectorFilter === f ? "bg-[var(--bg-surface)] text-[var(--brand-terracotta)] border border-[var(--border-default)]" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              {inspectorLoading ? (
                <TableSkeleton rows={6} cols={4} />
              ) : (
                <table className="w-full text-left border-collapse text-[14px]">
                  <thead className="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                    <tr>
                      <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Student</th>
                      <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">CGPA / BL</th>
                      <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Offer Tier</th>
                      <th className="px-4 py-2 text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">Status &amp; Reasons</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {inspectorStudents.map((s) => (
                      <tr key={s.Student_ID}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-[var(--text-primary)]">{s.Name}</div>
                          <div className="font-mono-data text-[13px] text-[var(--text-muted)] tracking-[0.03em]">{s.USN} &middot; {s.Dept}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono-data text-[13px] whitespace-nowrap">
                          {s.CGPA != null ? Number(s.CGPA).toFixed(2) : "—"} / {s.Active_Backlogs ?? 0}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`badge-base ${s.Highest_Offer_Tier && s.Highest_Offer_Tier !== "None" ? tierBadge(s.Highest_Offer_Tier) : "badge-neutral"}`}>
                            {s.Highest_Offer_Tier === "None" ? "Unplaced" : s.Highest_Offer_Tier}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`badge-base ${s.Is_Eligible ? "badge-verified" : "badge-danger"}`}>
                            {s.Is_Eligible ? "Eligible" : "Ineligible"}
                          </span>
                          {!s.Is_Eligible && s.Reasons && s.Reasons.length > 0 && (
                            <ul className="mt-1 text-[13px] text-[var(--danger-text)] list-disc list-inside space-y-0.5 tracking-[0.03em]">
                              {s.Reasons.map((r, i) => <li key={i}>{r}</li>)}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
      </Modal>
    </Layout>
  );
}
