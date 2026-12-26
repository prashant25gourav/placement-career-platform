import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Plus, Trash2 } from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";

export default function CompanyDirectory() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState({
    company_name: "",
    industry: "",
    location: "",
    website: "",
    hr_email: "",
  });

  const loadCompanies = async () => {
    setLoading(true);
    try {
      const res = await api.getCompanies();
      setCompanies(res.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      await api.addCompany(form);
      setModalOpen(false);
      setForm({ company_name: "", industry: "", location: "", website: "", hr_email: "" });
      setBanner({ type: "success", message: "Company registered successfully." });
      await loadCompanies();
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
      await api.deleteCompany(deleteTarget.Company_ID);
      setBanner({ type: "success", message: `Deleted "${deleteTarget.Company_Name}".` });
      setDeleteTarget(null);
      await loadCompanies();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout
      title="Company Directory"
      subtitle="Register and manage recruiting partner organizations"
      requiredRole="admin"
    >
      <div className="flex items-center justify-between mb-4">
        <div className="text-[14px] text-[#B4B2A8]">
          <strong className="font-mono-data text-[#F5F4EF]">{companies.length}</strong> registered partner(s)
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="inst-btn-primary">
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          Register Company
        </button>
      </div>

      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[14px] flex items-center gap-2 ${
            banner.type === "error"
              ? "border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.12)] text-[#FCA5A5]"
              : "border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.12)] text-[#86EFAC]"
          }`}
        >
          {banner.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      <div className="inst-card overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : companies.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[#95938A]">No companies registered yet.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="bg-[#262624] border-b border-[#2E2E2B]">
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">ID</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Company</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Industry</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">Location</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A]">HR Contact</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.03em] text-[#95938A] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E2E2B]">
                {companies.map((c) => (
                  <tr key={c.Company_ID} className="hover:bg-[#262624]">
                    <td className="px-4 py-3 font-mono-data text-[12px] text-[#95938A]">{c.Company_ID}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#F5F4EF]">{c.Company_Name}</div>
                      {c.Website && (
                        <a
                          href={c.Website}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] text-[#D97757] hover:underline"
                        >
                          {c.Website.replace(/^https?:\/\//, "")}
                          <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#B4B2A8]">{c.Industry || "—"}</td>
                    <td className="px-4 py-3 text-[#B4B2A8]">{c.Location || "—"}</td>
                    <td className="px-4 py-3 font-mono-data text-xs text-[#B4B2A8]">{c.HR_Email || "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        className="inst-btn-danger py-1 px-2 text-[12px]"
                        title="Delete company"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register Company"
        maxWidth="max-w-[460px]"
        busy={saving}
      >
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">Company Name</label>
            <input
              type="text"
              required
              value={form.company_name}
              onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              className="inst-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">Industry</label>
              <input
                type="text"
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                placeholder="FinTech, SaaS..."
                className="inst-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Bengaluru"
                className="inst-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">Website</label>
            <input
              type="url"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://company.com/careers"
              className="inst-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.03em] text-[#B4B2A8] mb-1">HR Email</label>
            <input
              type="email"
              value={form.hr_email}
              onChange={(e) => setForm({ ...form, hr_email: e.target.value })}
              placeholder="careers@company.com"
              className="inst-input"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => setModalOpen(false)} className="inst-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="inst-btn-primary">
              {saving ? "Saving..." : "Register"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Company"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.Company_Name}"? Any drives associated with this company may also be affected.`
            : ""
        }
        confirmLabel="Delete Company"
        busy={deleting}
      />
    </Layout>
  );
}
