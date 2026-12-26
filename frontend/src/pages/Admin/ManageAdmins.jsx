import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, ShieldCheck } from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import TableSkeleton from "../../components/TableSkeleton";
import api from "../../api";
import { ADMIN_DEPARTMENTS, RNSIT_EMAIL_REGEX } from "../../constants/branches";

export default function ManageAdmins() {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    department: "CSE",
    password: "",
  });

  const loadAdmins = async () => {
    setLoading(true);
    try {
      const res = await api.listAdmins();
      setAdmins(res.data || []);
    } catch (err) {
      setBanner({ type: "error", message: err.message || "Failed to load admin accounts." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdmins();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBanner(null);
    if (!RNSIT_EMAIL_REGEX.test(form.email.trim())) {
      setBanner({ type: "error", message: "Admin email must end with @rnsit.ac.in." });
      return;
    }
    setSaving(true);
    try {
      await api.createAdmin({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        department: form.department,
        password: form.password,
      });
      setModalOpen(false);
      setForm({ name: "", email: "", department: "CSE", password: "" });
      setBanner({ type: "success", message: "New Admin account provisioned successfully." });
      await loadAdmins();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout
      title="Manage Admins"
      subtitle="View and provision internal RNSIT placement admin accounts"
      requiredRole="admin"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-[14px] text-[var(--text-secondary)]">
          <strong className="font-mono-data text-[var(--text-primary)]">{admins.length}</strong> provisioned admin account(s)
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="inst-btn-primary">
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          Provision Admin
        </button>
      </div>

      {banner && (
        <div
          className={`mb-4 px-3.5 py-2.5 rounded-[6px] border text-[14px] flex items-center gap-2 ${
            banner.type === "error"
              ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
              : "border-[var(--verified-border)] bg-[var(--verified-bg)] text-[var(--verified-text)]"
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
            <TableSkeleton rows={4} cols={4} />
          ) : admins.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">No admin accounts found.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[var(--text-muted)]">ID</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[var(--text-muted)]">Name</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[var(--text-muted)]">Email</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[var(--text-muted)]">Department</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {admins.map((adm) => (
                  <tr key={adm.Faculty_ID} className="hover:bg-[var(--bg-elevated)]">
                    <td className="px-4 py-3 font-mono-data text-[var(--text-muted)]">{adm.Faculty_ID}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[var(--brand-terracotta)]" strokeWidth={1.75} />
                      {adm.Name}
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[var(--text-secondary)]">{adm.Email}</td>
                    <td className="px-4 py-3">
                      <span className="badge-base badge-neutral">{adm.Dept || "TPO"}</span>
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
        title="Provision New Admin"
        maxWidth="max-w-[460px]"
        busy={saving}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Dr. Faculty Name"
              className="inst-input"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              RNSIT Email *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@rnsit.ac.in"
              className="inst-input"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Department *
            </label>
            <select
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className="inst-input"
            >
              {ADMIN_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] mb-1">
              Temporary Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Minimum 6 characters"
              className="inst-input"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => setModalOpen(false)} className="inst-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="inst-btn-primary">
              {saving ? "Provisioning..." : "Create Admin"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
