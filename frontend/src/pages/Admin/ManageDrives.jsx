import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import TableSkeleton, { CardSkeleton } from "../../components/TableSkeleton";
import api from "../../api";
import { useToast } from "../../context/ToastContext";
import {
  ALLOWED_BRANCHES,
  classifyPreviewTier,
  formatTierLabel,
  isPremierTier,
} from "../../constants/branches";

function getInitial(name) {
  if (!name) return "?";
  return String(name).trim().charAt(0).toUpperCase();
}

function formatDisplayDate(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatCompensation(d) {
  if (d.Package_LPA != null && d.Package_LPA !== "") {
    return `₹${Number(d.Package_LPA).toFixed(2)} LPA`;
  }
  if (d.Stipend != null && d.Stipend !== "") {
    return `₹${Number(d.Stipend).toLocaleString("en-IN")}/mo`;
  }
  return "-";
}

function formatBranches(raw) {
  if (!raw || String(raw).trim().toUpperCase() === "ALL") return "All";
  return String(raw)
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean)
    .join(", ");
}

function TierPill({ tier }) {
  const label = formatTierLabel(tier || "TIER_3", true);
  if (isPremierTier(tier)) {
    return (
      <span
        title={formatTierLabel(tier)}
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13.5px] font-medium border bg-[var(--super-dream-bg)] border-[var(--super-dream-border)] text-[var(--super-dream-text)] whitespace-nowrap"
      >
        {label}
      </span>
    );
  }
  return (
    <span
      title={formatTierLabel(tier || "TIER_3")}
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13.5px] font-medium border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-secondary)] whitespace-nowrap"
    >
      {label}
    </span>
  );
}

function StatusDotPill({ status }) {
  const isOpen = String(status || "").toLowerCase() === "open" || status === "Eligible";
  const isClosed =
    String(status || "").toLowerCase() === "closed" || status === "Ineligible";
  const dotColor = isOpen
    ? "var(--dot-sage)"
    : isClosed
      ? "var(--dot-rose)"
      : "var(--text-muted)";

  return (
    <span className="status-pill text-[13.5px]">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      <span>{status}</span>
    </span>
  );
}

function previewTier(jobType, lpa) {
  return classifyPreviewTier(jobType, lpa);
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

const LABEL_CLS =
  "block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal";

export default function ManageDrives() {
  const toast = useToast();
  const [drives, setDrives] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  const [statusFilter, setStatusFilter] = useState("all"); // all | open | closed
  const [tierFilter, setTierFilter] = useState("all"); // all | premier_group | TIER_1 | TIER_2 | TIER_3 | Internship
  const [sortBy, setSortBy] = useState("newest"); // newest | package_desc | cgpa_asc
  const [searchQuery, setSearchQuery] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [togglingDriveIds, setTogglingDriveIds] = useState(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Inline quick-register company state inside Create Drive modal
  const [quickCompanyOpen, setQuickCompanyOpen] = useState(false);
  const [savingQuickCompany, setSavingQuickCompany] = useState(false);
  const [quickCompanyForm, setQuickCompanyForm] = useState({
    company_name: "",
    industry: "",
    location: "",
    hr_email: "",
    website: "",
  });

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
    setQuickCompanyOpen(false);
    setQuickCompanyForm({ company_name: "", industry: "", location: "", hr_email: "", website: "" });
    setForm({ ...EMPTY_FORM, company_id: companies[0] ? String(companies[0].Company_ID) : "" });
    setModalOpen(true);
  };

  const handleQuickCreateCompany = async () => {
    const cleanName = quickCompanyForm.company_name.trim();
    if (!cleanName) {
      toast.error("Company name is required.");
      return;
    }
    setSavingQuickCompany(true);
    let newCompanyId = null;
    try {
      const res = await api.addCompany({
        company_name: cleanName,
        industry: quickCompanyForm.industry.trim(),
        location: quickCompanyForm.location.trim(),
        hr_email: quickCompanyForm.hr_email.trim(),
        website: quickCompanyForm.website.trim(),
      });
      newCompanyId = res.data && res.data.company_id;
    } catch (err) {
      toast.error(err.message || "Failed to register company.");
      setSavingQuickCompany(false);
      return;
    }

    // Creation succeeded; clear quick-create form so retries cannot duplicate it
    setQuickCompanyForm({ company_name: "", industry: "", location: "", hr_email: "", website: "" });
    setQuickCompanyOpen(false);
    if (newCompanyId) {
      const optimisticCompany = { Company_ID: newCompanyId, Company_Name: cleanName };
      setCompanies((prev) =>
        prev.some((c) => Number(c.Company_ID) === Number(newCompanyId))
          ? prev
          : [...prev, optimisticCompany]
      );
      setForm((prev) => ({ ...prev, company_id: String(newCompanyId) }));
    }

    try {
      const coRes = await api.getCompanies();
      setCompanies(coRes.data || []);
      toast.success(`Registered "${cleanName}" and selected it.`);
    } catch (refreshErr) {
      toast.warning(
        `Registered "${cleanName}", but could not refresh the full company list: ${refreshErr.message || "network error"}`
      );
    } finally {
      setSavingQuickCompany(false);
    }
  };

  const handleToggleDriveStatus = async (drive) => {
    const driveId = drive.Internship_ID;
    const isCurrentlyOpen = String(drive.Status || "Open").toLowerCase() === "open";
    const nextStatus = isCurrentlyOpen ? "Closed" : "Open";
    setTogglingDriveIds((prev) => {
      const next = new Set(prev);
      next.add(driveId);
      return next;
    });
    setBanner(null);
    try {
      await api.updateDriveStatus(driveId, nextStatus);
      const msg = `Drive "${drive.Company_Name} - ${drive.Role}" marked as ${nextStatus}.`;
      setBanner({ type: "success", message: msg });
      toast.success(msg);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to update drive status.");
    } finally {
      setTogglingDriveIds((prev) => {
        const next = new Set(prev);
        next.delete(driveId);
        return next;
      });
    }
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
        const msg = `Drive updated (${formatTierLabel(res.data.placement_tier, true)}). Re-evaluated ${s ? `${s.eligible_count} eligible / ${s.ineligible_count} ineligible` : "eligibility"}.`;
        setBanner({ type: "success", message: msg });
        toast.success(msg);
      } else {
        const res = await api.addInternship(payload);
        const s = res.data && res.data.eligibility_summary;
        const msg = `Drive created (${formatTierLabel(res.data.placement_tier, true)}). Evaluated ${s ? `${s.eligible_count} eligible / ${s.ineligible_count} ineligible` : "eligibility"}.`;
        setBanner({ type: "success", message: msg });
        toast.success(msg);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to save drive.");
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
      toast.success("Drive and its eligibility records deleted.");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      toast.error(err.message || "Failed to delete drive.");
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

  const openCount = drives.filter((d) => String(d.Status || "").toLowerCase() === "open").length;
  const dreamCount = drives.filter(
    (d) => d.Placement_Tier === "TIER_1" || d.Placement_Tier === "TIER_2"
  ).length;
  const internshipCount = drives.filter((d) => d.Placement_Tier === "Internship").length;

  const filteredDrives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = drives.filter((d) => {
      const st = String(d.Status || "").toLowerCase();
      if (statusFilter === "open" && st !== "open") return false;
      if (statusFilter === "closed" && st !== "closed") return false;

      if (tierFilter === "premier_group") {
        if (d.Placement_Tier !== "TIER_1" && d.Placement_Tier !== "TIER_2") return false;
      } else if (tierFilter !== "all" && d.Placement_Tier !== tierFilter) {
        return false;
      }

      if (q) {
        const hay = `${d.Company_Name || ""} ${d.Role || ""} ${d.Allowed_Branches || ""} ${d.Placement_Tier || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "package_desc") {
        const pa = a.Package_LPA != null ? Number(a.Package_LPA) : -1;
        const pb = b.Package_LPA != null ? Number(b.Package_LPA) : -1;
        if (pb !== pa) return pb - pa;
        return Number(b.Stipend || 0) - Number(a.Stipend || 0);
      }
      if (sortBy === "cgpa_asc") {
        return Number(a.Min_CGPA || 0) - Number(b.Min_CGPA || 0);
      }
      return Number(b.Internship_ID || 0) - Number(a.Internship_ID || 0);
    });
  }, [drives, statusFilter, tierFilter, sortBy, searchQuery]);

  const computedTier = previewTier(form.job_type, form.package_lpa);

  const kpiCards = [
    {
      id: "total",
      label: "Total Drives",
      icon: Briefcase,
      count: loading ? "-" : drives.length,
      active: statusFilter === "all" && tierFilter === "all",
      onClick: () => {
        setStatusFilter("all");
        setTierFilter("all");
      },
    },
    {
      id: "open",
      label: "Open Drives",
      icon: CheckCircle2,
      count: loading ? "-" : openCount,
      active: statusFilter === "open" && tierFilter === "all",
      onClick: () => {
        setStatusFilter("open");
        setTierFilter("all");
      },
    },
    {
      id: "premier",
      label: "Tier 1 & Tier 2",
      icon: Award,
      count: loading ? "-" : dreamCount,
      active: tierFilter === "premier_group",
      onClick: () => {
        setStatusFilter("all");
        setTierFilter("premier_group");
      },
    },
    {
      id: "internships",
      label: "Internships",
      icon: GraduationCap,
      count: loading ? "-" : internshipCount,
      active: tierFilter === "Internship",
      onClick: () => {
        setStatusFilter("all");
        setTierFilter("Internship");
      },
    },
  ];

  return (
    <Layout
      title="Manage Drives"
      requiredRole="admin"
      headerActions={
        <button
          type="button"
          onClick={openCreate}
          className="inst-btn-primary px-5 py-2.5 text-[14.5px]"
        >
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          New Drive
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

      {/* Compact 4-Column Monochrome KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={`bg-[var(--bg-surface)] border rounded-[20px] p-5 text-left transition-colors ${
                card.active
                  ? "border-[var(--border-strong)]"
                  : "border-[var(--border-default)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
                <Icon className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                <span className="truncate">{card.label}</span>
              </div>
              <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
                {card.count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Unified Filter, Sort & Search Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-2.5 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)]">
          {[
            { id: "all", label: "All" },
            { id: "open", label: "Open" },
            { id: "closed", label: "Closed" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-[14px] font-medium transition-colors ${
                statusFilter === tab.id
                  ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by tier"
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="all">All Tiers</option>
          <option value="premier_group">Tier 1 &amp; Tier 2</option>
          <option value="TIER_1">Tier 1 (Premier Offer)</option>
          <option value="TIER_2">Tier 2 (Standard Offer)</option>
          <option value="TIER_3">Tier 3 (Entry Offer)</option>
          <option value="Internship">Internship</option>
        </select>

        <select
          aria-label="Sort drives"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="newest">Newest</option>
          <option value="package_desc">Package: High → Low</option>
          <option value="cgpa_asc">CGPA: Low → High</option>
        </select>

        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search company, role, branch..."
            className="inst-input py-2 pl-10 pr-3.5 text-[14.5px] rounded-xl"
          />
        </div>
      </div>

      {/* Drive Cards List (Contained Desktop Scroll) */}
      <div className="lg:max-h-[62vh] lg:overflow-y-auto overscroll-y-contain pr-2 space-y-3.5">
        {loading ? (
          <CardSkeleton count={4} />
        ) : filteredDrives.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center text-[14.5px] text-[var(--text-muted)]">
            {drives.length === 0
              ? "No drives posted yet."
              : "No drives match your current filters."}
          </div>
        ) : (
          filteredDrives.map((d) => {
            const maxBl = Number(d.Max_Backlogs ?? 0);
            const branchLabel = formatBranches(d.Allowed_Branches);
            return (
              <article
                key={d.Internship_ID}
                className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors"
              >
                {/* Left Block */}
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[18px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                    {getInitial(d.Company_Name)}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif-display text-[21px] font-medium leading-[1.25] text-[var(--text-primary)]">
                        {d.Role}
                      </h3>
                      <TierPill tier={d.Placement_Tier} />
                      <StatusDotPill status={d.Status} />
                    </div>

                    <div className="text-[14.5px] text-[var(--text-secondary)] mt-0.5">
                      {d.Company_Name}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <GraduationCap className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data">≥ {Number(d.Min_CGPA || 0).toFixed(2)}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="font-mono-data">
                          ≤ {maxBl} {maxBl === 1 ? "Backlog" : "Backlogs"}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="truncate max-w-[260px]" title={branchLabel}>
                          {branchLabel}
                        </span>
                      </span>
                      {d.Deadline && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                          <span className="font-mono-data">{formatDisplayDate(d.Deadline)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Block */}
                <div className="flex flex-col lg:items-end justify-between gap-3 shrink-0">
                  <div className="font-serif-display text-[24px] font-medium leading-none text-[var(--text-primary)] tabular-nums">
                    {formatCompensation(d)}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openInspector(d, false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[14px] font-medium text-[var(--text-primary)] transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                      Eligibility
                    </button>
                    <button
                      type="button"
                      disabled={togglingDriveIds.has(d.Internship_ID)}
                      onClick={() => handleToggleDriveStatus(d)}
                      title={String(d.Status || "Open").toLowerCase() === "open" ? "Close drive" : "Reopen drive"}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[14px] font-medium transition-colors disabled:opacity-50 ${
                        String(d.Status || "Open").toLowerCase() === "open"
                          ? "text-[var(--text-secondary)] hover:border-[var(--dot-rose)]/50 hover:text-[var(--dot-rose)]"
                          : "text-[var(--text-secondary)] hover:border-[var(--dot-sage)]/50 hover:text-[var(--dot-sage)]"
                      }`}
                    >
                      <Power className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      {togglingDriveIds.has(d.Internship_ID)
                        ? "Updating..."
                        : String(d.Status || "Open").toLowerCase() === "open"
                          ? "Close Drive"
                          : "Reopen Drive"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(d)}
                      title="Edit drive"
                      aria-label="Edit drive"
                      className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
                    >
                      <Pencil className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(d)}
                      title="Delete drive"
                      aria-label="Delete drive"
                      className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--dot-rose)]/50 text-[var(--text-muted)] hover:text-[var(--dot-rose)] flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Create / Edit Drive Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit Recruitment Drive" : "Create Recruitment Drive"}
        maxWidth="max-w-[620px]"
        busy={saving || savingQuickCompany}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-[14px] font-medium text-[var(--text-secondary)] normal-case tracking-normal">
                  Company
                </label>
                {!editingId && (
                  <button
                    type="button"
                    onClick={() => setQuickCompanyOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[var(--brand-terracotta)] hover:underline whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" strokeWidth={2} />
                    {quickCompanyOpen ? "Hide form" : "New Company"}
                  </button>
                )}
              </div>
              <select
                required
                disabled={Boolean(editingId)}
                value={form.company_id}
                onChange={(e) => setForm({ ...form, company_id: e.target.value })}
                className="inst-input bg-[var(--bg-elevated)]"
              >
                <option value="">Select company...</option>
                {companies.map((c) => (
                  <option key={c.Company_ID} value={c.Company_ID}>
                    {c.Company_Name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Role Title</label>
              <input
                type="text"
                required
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="inst-input bg-[var(--bg-elevated)]"
              />
            </div>
          </div>

          {!editingId && quickCompanyOpen && (
            <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-medium text-[var(--text-primary)]">
                  Quick-Register Company
                </span>
                <button
                  type="button"
                  onClick={() => setQuickCompanyOpen(false)}
                  aria-label="Close new company form"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={quickCompanyForm.company_name}
                  onChange={(e) =>
                    setQuickCompanyForm({ ...quickCompanyForm, company_name: e.target.value })
                  }
                  placeholder="Company name *"
                  className="inst-input bg-[var(--bg-surface)] text-[14.5px] py-2"
                />
                <input
                  type="text"
                  value={quickCompanyForm.industry}
                  onChange={(e) =>
                    setQuickCompanyForm({ ...quickCompanyForm, industry: e.target.value })
                  }
                  placeholder="Industry (e.g., FinTech)"
                  className="inst-input bg-[var(--bg-surface)] text-[14.5px] py-2"
                />
                <input
                  type="text"
                  value={quickCompanyForm.location}
                  onChange={(e) =>
                    setQuickCompanyForm({ ...quickCompanyForm, location: e.target.value })
                  }
                  placeholder="Location (e.g., Bengaluru)"
                  className="inst-input bg-[var(--bg-surface)] text-[14.5px] py-2"
                />
                <input
                  type="email"
                  value={quickCompanyForm.hr_email}
                  onChange={(e) =>
                    setQuickCompanyForm({ ...quickCompanyForm, hr_email: e.target.value })
                  }
                  placeholder="HR Email"
                  className="inst-input bg-[var(--bg-surface)] text-[14.5px] py-2"
                />
                <input
                  type="url"
                  value={quickCompanyForm.website}
                  onChange={(e) =>
                    setQuickCompanyForm({ ...quickCompanyForm, website: e.target.value })
                  }
                  placeholder="Careers Website URL"
                  className="inst-input bg-[var(--bg-surface)] text-[14.5px] py-2 sm:col-span-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingQuickCompany}
                  onClick={() => setQuickCompanyOpen(false)}
                  className="inst-btn-secondary py-1.5 px-3.5 text-[14px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingQuickCompany}
                  onClick={handleQuickCreateCompany}
                  className="inst-btn-primary py-1.5 px-4 text-[14px]"
                >
                  {savingQuickCompany ? "Saving..." : "Add & Select"}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className={LABEL_CLS}>Job Type</label>
              <select
                value={form.job_type}
                onChange={(e) => setForm({ ...form, job_type: e.target.value })}
                className="inst-input bg-[var(--bg-elevated)]"
              >
                <option value="Full-Time">Full-Time</option>
                <option value="Internship">Internship</option>
                <option value="Both">Both</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Package (LPA)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.package_lpa}
                onChange={(e) => setForm({ ...form, package_lpa: e.target.value })}
                placeholder="10.5"
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Stipend / Month</label>
              <input
                type="number"
                min="0"
                value={form.stipend}
                onChange={(e) => setForm({ ...form, stipend: e.target.value })}
                placeholder="35000"
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl text-[14px]">
            <span className="text-[var(--text-secondary)]">Classified Placement Tier</span>
            <TierPill tier={computedTier} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className={LABEL_CLS}>Min CGPA</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={form.min_cgpa}
                onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })}
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Max Backlogs</label>
              <input
                type="number"
                min="0"
                value={form.max_backlogs}
                onChange={(e) => setForm({ ...form, max_backlogs: e.target.value })}
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="inst-input bg-[var(--bg-elevated)]"
              >
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
              </select>
            </div>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className={LABEL_CLS}>Allowed Branches</label>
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
                        className={`px-3 py-1 text-[13.5px] font-medium rounded-full border transition-colors ${
                          isAll
                            ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] border-[var(--brand-primary)]"
                            : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-default)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        All
                      </button>
                      {ALLOWED_BRANCHES.map((b) => {
                        const active = selectedSet.has(b);
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => toggleBranch(b)}
                            className={`px-3 py-1 text-[13.5px] font-medium rounded-full border transition-colors ${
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
              <label className={LABEL_CLS}>Duration (optional)</label>
              <input
                type="text"
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                placeholder="6 Months"
                className="inst-input bg-[var(--bg-elevated)]"
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Required Skills (comma-separated)</label>
            <input
              type="text"
              value={form.required_skills}
              onChange={(e) => setForm({ ...form, required_skills: e.target.value })}
              placeholder="Python, SQL, REST API, Docker"
              className="inst-input bg-[var(--bg-elevated)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={LABEL_CLS}>Drive Date</label>
              <input
                type="date"
                value={form.drive_date}
                onChange={(e) => setForm({ ...form, drive_date: e.target.value })}
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Deadline</label>
              <input
                type="date"
                value={form.deadline}
                onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                className="inst-input font-mono-data bg-[var(--bg-elevated)]"
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="inst-input bg-[var(--bg-elevated)] resize-y"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2.5 border-t border-[var(--border-default)]">
            <button
              type="button"
              disabled={saving || savingQuickCompany}
              onClick={() => setModalOpen(false)}
              className="inst-btn-secondary px-5 py-2 text-[14.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || savingQuickCompany}
              className="inst-btn-primary px-5 py-2 text-[14.5px]"
            >
              {saving
                ? "Saving & Evaluating..."
                : editingId
                  ? "Save & Recompute"
                  : "Create & Evaluate"}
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
            ? `Delete "${deleteTarget.Company_Name} - ${deleteTarget.Role}"? All computed eligibility records for this drive will also be removed.`
            : ""
        }
        confirmLabel="Delete Drive"
        busy={deleting}
      />

      {/* Eligibility Inspector Modal */}
      <Modal
        open={Boolean(inspectorDrive)}
        onClose={() => setInspectorDrive(null)}
        title={
          inspectorDrive
            ? `${inspectorDrive.Company_Name} - ${inspectorDrive.Role}`
            : "Eligibility Matrix"
        }
        subtitle={
          inspectorDrive
            ? `${inspectorDrive.Placement_Tier} · ≥ ${Number(inspectorDrive.Min_CGPA || 0).toFixed(2)} CGPA · ≤ ${inspectorDrive.Max_Backlogs ?? 0} BL · ${formatBranches(inspectorDrive.Allowed_Branches)}`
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
              className="inst-btn-secondary py-1.5 px-3.5 text-[14px]"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              Recompute
            </button>
          )
        }
      >
        <div className="px-5 py-3 bg-[var(--bg-canvas)] border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13.5px]">
            <span className="status-pill font-mono-data">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: "var(--dot-sage)" }}
              />
              {inspectorData ? inspectorData.eligible_count : 0} Eligible
            </span>
            <span className="status-pill font-mono-data">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: "var(--dot-rose)" }}
              />
              {inspectorData ? inspectorData.ineligible_count : 0} Ineligible
            </span>
          </div>
          <div className="inline-flex p-1 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-full gap-0.5">
            {["all", "eligible", "ineligible"].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setInspectorFilter(f)}
                className={`px-3 py-1 text-[13.5px] font-medium rounded-full capitalize transition-colors ${
                  inspectorFilter === f
                    ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
          ) : inspectorStudents.length === 0 ? (
            <div className="px-6 py-10 text-center text-[14.5px] text-[var(--text-muted)]">
              No students match this filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[14.5px]">
              <thead className="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
                <tr>
                  <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)]">
                    Student
                  </th>
                  <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)]">
                    CGPA / BL
                  </th>
                  <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)]">
                    Offer Tier
                  </th>
                  <th className="px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-muted)]">
                    Status &amp; Reasons
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {inspectorStudents.map((s) => (
                  <tr key={s.Student_ID} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">{s.Name}</div>
                      <div className="font-mono-data text-[13.5px] text-[var(--text-muted)]">
                        {s.USN} · {s.Dept}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[14px] text-[var(--text-primary)] whitespace-nowrap">
                      {s.CGPA != null ? Number(s.CGPA).toFixed(2) : "-"} / {s.Active_Backlogs ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      {s.Highest_Offer_Tier && s.Highest_Offer_Tier !== "None" ? (
                        <TierPill tier={s.Highest_Offer_Tier} />
                      ) : (
                        <span className="status-pill text-[13.5px] text-[var(--text-secondary)]">
                          Unplaced
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusDotPill status={s.Is_Eligible ? "Eligible" : "Ineligible"} />
                      {!s.Is_Eligible && s.Reasons && s.Reasons.length > 0 && (
                        <div className="mt-1 text-[13.5px] text-[var(--lock-text)] space-y-0.5">
                          {s.Reasons.map((r, i) => (
                            <div key={i}>{r}</div>
                          ))}
                        </div>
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
