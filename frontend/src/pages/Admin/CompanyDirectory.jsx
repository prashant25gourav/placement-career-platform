import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Plus, Trash2, X } from "lucide-react";
import Layout from "../../components/Layout";
import api from "../../api";

export default function CompanyDirectory() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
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

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete company "${c.Company_Name}"?`)) return;
    setBanner(null);
    try {
      await api.deleteCompany(c.Company_ID);
      setBanner({ type: "success", message: `Deleted "${c.Company_Name}".` });
      await loadCompanies();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    }
  };

  return (
    <Layout
      title="Company Directory"
      subtitle="Register and manage recruiting partner organizations"
      requiredRole="admin"
    >
      <div className="flex items-center justify-between mb-4">
        <div className="text-[13px] text-[#475569]">
          <strong className="font-mono-data text-[#111827]">{companies.length}</strong> registered partner(s)
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="inst-btn-primary">
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          Register Company
        </button>
      </div>

      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-center gap-2 ${
            banner.type === "error"
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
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
            <div className="p-8 text-center text-[13px] text-[#64748B]">Loading companies...</div>
          ) : companies.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#64748B]">No companies registered yet.</div>
          ) : (
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[#EEF2F6] border-b border-[#DDE2E9]">
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">ID</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Company</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Industry</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Location</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">HR Contact</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {companies.map((c) => (
                  <tr key={c.Company_ID} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono-data text-[12px] text-[#64748B]">#{c.Company_ID}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111827]">{c.Company_Name}</div>
                      {c.Website && (
                        <a
                          href={c.Website}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] text-[#1B365D] hover:underline"
                        >
                          {c.Website.replace(/^https?:\/\//, "")}
                          <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#475569]">{c.Industry || "—"}</td>
                    <td className="px-4 py-3 text-[#475569]">{c.Location || "—"}</td>
                    <td className="px-4 py-3 font-mono-data text-[12.5px] text-[#475569]">{c.HR_Email || "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div className="inst-card w-full max-w-[460px] p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DDE2E9] mb-4">
              <h3 className="text-[16px] font-semibold text-[#111827]">Register Company</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#64748B]" strokeWidth={1.75} />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  className="inst-input"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Industry</label>
                  <input
                    type="text"
                    value={form.industry}
                    onChange={(e) => setForm({ ...form, industry: e.target.value })}
                    placeholder="FinTech, SaaS..."
                    className="inst-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Location</label>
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">Website</label>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  placeholder="https://company.com/careers"
                  className="inst-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">HR Email</label>
                <input
                  type="email"
                  value={form.hr_email}
                  onChange={(e) => setForm({ ...form, hr_email: e.target.value })}
                  placeholder="careers@company.com"
                  className="inst-input"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="inst-btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="inst-btn-primary">
                  {saving ? "Saving..." : "Register"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
