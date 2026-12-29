import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Mail,
  Pencil,
  Power,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api, { getStoredUser } from "../../api";
import { useToast } from "../../context/ToastContext";
import {
  ADMIN_DEPARTMENTS,
  ALLOWED_BRANCHES,
  RNSIT_EMAIL_REGEX,
} from "../../constants/branches";

function getAdminInitials(name) {
  if (!name) return "AD";
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter((p) => !/^(dr|prof|mr|mrs|ms)\.?$/i.test(p));
  const source = parts.length > 0 ? parts : String(name).trim().split(/\s+/);
  return source
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

const LABEL_CLS =
  "block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal";

export default function ManageAdmins() {
  const toast = useToast();
  const { data: currentUser } = getStoredUser();
  const currentEmail = String((currentUser && currentUser.Email) || "").trim().toLowerCase();

  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name_asc"); // name_asc | dept_asc

  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editBranches, setEditBranches] = useState([]);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    department: "CSE",
    assigned_branches: ["CSE"],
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

  const openModal = () => {
    setFormError("");
    setForm({
      name: "",
      email: "",
      department: "CSE",
      assigned_branches: ["CSE"],
      password: "",
    });
    setModalOpen(true);
  };

  const toggleCreateBranch = (branch) => {
    setForm((prev) => {
      const exists = prev.assigned_branches.includes(branch);
      const next = exists
        ? prev.assigned_branches.filter((b) => b !== branch)
        : [...prev.assigned_branches, branch];
      return { ...prev, assigned_branches: next };
    });
  };

  const toggleEditBranch = (branch) => {
    setEditBranches((prev) =>
      prev.includes(branch) ? prev.filter((b) => b !== branch) : [...prev, branch]
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setBanner(null);
    setFormError("");
    if (!RNSIT_EMAIL_REGEX.test(form.email.trim())) {
      setFormError("Coordinator email must end with @rnsit.ac.in.");
      return;
    }
    if (form.assigned_branches.length === 0) {
      setFormError("Assign at least one branch to this Coordinator.");
      return;
    }
    if (form.password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    if (form.password.length > 128) {
      setFormError("Password must not exceed 128 characters.");
      return;
    }
    setSaving(true);
    try {
      await api.createAdmin({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        department: form.department,
        admin_role: "COORDINATOR",
        assigned_branches: form.assigned_branches,
        password: form.password,
      });
      setModalOpen(false);
      setBanner({ type: "success", message: "New Coordinator account provisioned successfully." });
      toast.success("New Coordinator account provisioned successfully.");
      await loadAdmins();
    } catch (err) {
      setFormError(err.message || "Failed to provision coordinator account.");
      toast.error(err.message || "Failed to provision coordinator account.");
    } finally {
      setSaving(false);
    }
  };

  const openEditBranches = (adm) => {
    setFormError("");
    setEditTarget(adm);
    setEditBranches(
      Array.isArray(adm.assigned_branches)
        ? adm.assigned_branches.filter((b) => b !== "ALL")
        : String(adm.Assigned_Branches || adm.Dept || "")
            .split(",")
            .map((b) => b.trim())
            .filter((b) => b && b !== "ALL")
    );
  };

  const handleSaveBranches = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    if (editBranches.length === 0) {
      setFormError("Assign at least one branch.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await api.updateAdmin(editTarget.Faculty_ID, { assigned_branches: editBranches });
      setEditTarget(null);
      setBanner({
        type: "success",
        message: `Updated assigned branches for ${editTarget.Name}.`,
      });
      await loadAdmins();
    } catch (err) {
      setFormError(err.message || "Failed to update branches.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (adm) => {
    setBanner(null);
    try {
      const nextActive = !adm.Is_Active;
      await api.updateAdmin(adm.Faculty_ID, { is_active: nextActive });
      setBanner({
        type: "success",
        message: `${adm.Name} has been ${nextActive ? "reactivated" : "deactivated"}.`,
      });
      await loadAdmins();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    }
  };

  const departments = useMemo(
    () =>
      Array.from(
        new Set(admins.map((a) => String(a.Dept || "TPO").trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [admins]
  );

  const activeCount = useMemo(
    () => admins.filter((a) => a.Is_Active !== false).length,
    [admins]
  );

  const hasFilters = Boolean(searchQuery.trim()) || deptFilter !== "all";

  const filteredAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admins
      .filter((a) => {
        const dept = String(a.Dept || "TPO").trim();
        if (deptFilter !== "all" && dept !== deptFilter) return false;
        if (q) {
          const hay = `${a.Name || ""} ${a.Email || ""} ${dept} ${a.Admin_Role || ""} ${a.Assigned_Branches || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "dept_asc") {
          const d = String(a.Dept || "TPO").localeCompare(String(b.Dept || "TPO"));
          if (d !== 0) return d;
        }
        return String(a.Name || "").localeCompare(String(b.Name || ""));
      });
  }, [admins, searchQuery, deptFilter, sortBy]);

  return (
    <Layout
      title="Manage Admins"
      requiredRole="admin"
      headerActions={
        <button
          type="button"
          onClick={openModal}
          className="inst-btn-primary px-5 py-2.5 text-[14.5px]"
        >
          <UserPlus className="w-4 h-4" strokeWidth={1.75} />
          Provision Coordinator
        </button>
      }
    >
      {/* Calm Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] border-l-2 text-[14.5px] text-[var(--text-primary)] flex items-center justify-between gap-3 ${
            banner.type === "error"
              ? "border-l-[var(--dot-rose)]"
              : "border-l-[var(--dot-sage)]"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {banner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--dot-sage)]" strokeWidth={1.75} />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Compact 3-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <ShieldCheck className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Total Admins</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : admins.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Building2 className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Departments</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : departments.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <UserCheck className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Active Access</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : activeCount}
          </div>
        </div>
      </div>

      {/* Compact Filter & Search Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-2.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, role, or branch..."
            className="inst-input py-2 pl-10 pr-3.5 text-[14.5px] rounded-xl"
          />
        </div>

        <select
          aria-label="Filter by department"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort admins"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="name_asc">Name: A → Z</option>
          <option value="dept_asc">Department: A → Z</option>
        </select>
      </div>

      {/* Admin Cards Grid (Contained Desktop Scroll) */}
      <div className="lg:max-h-[60vh] lg:overflow-y-auto overscroll-y-contain pr-2">
        {loading ? (
          <CardSkeleton count={4} />
        ) : filteredAdmins.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center space-y-3">
            <div className="text-[14.5px] text-[var(--text-muted)]">
              {admins.length === 0
                ? "No admin accounts found"
                : "No admin accounts match the current filters"}
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setDeptFilter("all");
                }}
                className="inst-btn-secondary py-1.5 px-4 text-[14px]"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredAdmins.map((adm) => {
              const isSelf =
                Boolean(currentEmail) &&
                String(adm.Email || "").trim().toLowerCase() === currentEmail;
              const isSuper = adm.Admin_Role === "SUPER_ADMIN";
              const isActive = adm.Is_Active !== false;
              const branchesList = isSuper
                ? ["All Branches"]
                : Array.isArray(adm.assigned_branches)
                  ? adm.assigned_branches
                  : String(adm.Assigned_Branches || adm.Dept || "")
                      .split(",")
                      .map((b) => b.trim())
                      .filter(Boolean);

              return (
                <article
                  key={adm.Faculty_ID}
                  className={`bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-5 flex flex-col justify-between gap-4 transition-colors ${
                    isActive ? "" : "opacity-65"
                  }`}
                >
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[16px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                        {getAdminInitials(adm.Name)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            title={adm.Name}
                            className="font-serif-display text-[21px] font-medium leading-[1.2] text-[var(--text-primary)] truncate"
                          >
                            {adm.Name}
                          </h3>
                          {isSelf && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-medium border bg-[var(--super-dream-bg)] border-[var(--super-dream-border)] text-[var(--super-dream-text)] whitespace-nowrap">
                              You
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="status-pill text-[12.5px]">
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: !isActive
                                  ? "var(--dot-rose)"
                                  : isSuper
                                    ? "var(--brand-terracotta)"
                                    : "var(--dot-sage)",
                              }}
                            />
                            <span>
                              {!isActive
                                ? "Inactive"
                                : isSuper
                                  ? "Super Admin"
                                  : "Coordinator"}
                            </span>
                          </span>
                          {branchesList.map((b) => (
                            <span
                              key={b}
                              className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-data text-[12.5px] text-[var(--text-secondary)]"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {!isSuper && !isSelf && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditBranches(adm)}
                          title="Assign branches"
                          aria-label="Assign branches"
                          className="w-8 h-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(adm)}
                          title={isActive ? "Deactivate coordinator" : "Reactivate coordinator"}
                          aria-label={isActive ? "Deactivate coordinator" : "Reactivate coordinator"}
                          className={`w-8 h-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center transition-colors ${
                            isActive
                              ? "text-[var(--text-muted)] hover:text-[var(--dot-rose)] hover:border-[var(--dot-rose)]/50"
                              : "text-[var(--dot-sage)] hover:border-[var(--dot-sage)]/50"
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Footer / Metadata Row */}
                  <div className="pt-3.5 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3 text-[14px] text-[var(--text-secondary)]">
                    <a
                      href={`mailto:${adm.Email}`}
                      className="inline-flex items-center gap-1.5 font-mono-data text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline min-w-0"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      <span className="truncate">{adm.Email}</span>
                    </a>
                    <span className="text-[13.5px] text-[var(--text-muted)]">
                      Dept: {adm.Dept || "TPO"}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Provision Coordinator Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Provision Coordinator"
        maxWidth="max-w-[480px]"
        busy={saving}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] border-l-2 border-l-[var(--dot-rose)] text-[14.5px] text-[var(--text-primary)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className={LABEL_CLS}>Full Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Dr. Faculty Name"
              className="inst-input bg-[var(--bg-elevated)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={LABEL_CLS}>Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@rnsit.ac.in"
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Department</label>
              <select
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="inst-input bg-[var(--bg-elevated)]"
              >
                {ADMIN_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5">
              Assigned Branches
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ALLOWED_BRANCHES.map((b) => {
                const active = form.assigned_branches.includes(b);
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => toggleCreateBranch(b)}
                    className={`px-3 py-1 rounded-full text-[13.5px] font-medium border transition-colors ${
                      active
                        ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] border-[var(--brand-primary)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-default)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {b}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Temporary Password</label>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Minimum 8 characters"
              className="inst-input bg-[var(--bg-elevated)]"
            />
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Use 8–128 characters.
            </p>
          </div>
          <div className="pt-2 flex justify-end gap-2.5 border-t border-[var(--border-default)]">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="inst-btn-secondary px-5 py-2 text-[14.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inst-btn-primary px-5 py-2 text-[14.5px]"
            >
              {saving ? "Provisioning..." : "Provision Coordinator"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Assigned Branches Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Assign Branches - ${editTarget.Name}` : "Assign Branches"}
        maxWidth="max-w-[460px]"
        busy={saving}
      >
        <form onSubmit={handleSaveBranches} className="space-y-4">
          {formError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] border-l-2 border-l-[var(--dot-rose)] text-[14.5px] text-[var(--text-primary)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[var(--dot-rose)]" strokeWidth={1.75} />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {ALLOWED_BRANCHES.map((b) => {
              const active = editBranches.includes(b);
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => toggleEditBranch(b)}
                  className={`px-3.5 py-1.5 rounded-full text-[14px] font-medium border transition-colors ${
                    active
                      ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] border-[var(--brand-primary)]"
                      : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-default)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {b}
                </button>
              );
            })}
          </div>

          <div className="pt-2 flex justify-end gap-2.5 border-t border-[var(--border-default)]">
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditTarget(null)}
              className="inst-btn-secondary px-5 py-2 text-[14.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inst-btn-primary px-5 py-2 text-[14.5px]"
            >
              {saving ? "Saving..." : "Save Branches"}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
