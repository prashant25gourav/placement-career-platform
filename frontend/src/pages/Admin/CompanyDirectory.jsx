import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  Mail,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Layout from "../../components/Layout";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import { CardSkeleton } from "../../components/TableSkeleton";
import api from "../../api";

function getInitial(name) {
  if (!name) return "?";
  return String(name).trim().charAt(0).toUpperCase();
}

function formatWebsiteLabel(url) {
  if (!url) return "";
  return String(url)
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
}

const LABEL_CLS =
  "block text-[14px] font-medium text-[var(--text-secondary)] mb-1.5 normal-case tracking-normal";

export default function CompanyDirectory() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name_asc"); // name_asc | name_desc | industry_asc | location_asc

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

  const industries = useMemo(
    () =>
      Array.from(new Set(companies.map((c) => (c.Industry || "").trim()).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [companies]
  );

  const locations = useMemo(
    () =>
      Array.from(new Set(companies.map((c) => (c.Location || "").trim()).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [companies]
  );

  const portalsCount = useMemo(
    () => companies.filter((c) => Boolean((c.Website || "").trim())).length,
    [companies]
  );

  const hasFilters =
    Boolean(searchQuery.trim()) || industryFilter !== "all" || locationFilter !== "all";

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companies
      .filter((c) => {
        if (industryFilter !== "all" && (c.Industry || "").trim() !== industryFilter) return false;
        if (locationFilter !== "all" && (c.Location || "").trim() !== locationFilter) return false;
        if (q) {
          const hay = `${c.Company_Name || ""} ${c.Industry || ""} ${c.Location || ""} ${c.HR_Email || ""} ${c.Website || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "name_desc") {
          return String(b.Company_Name || "").localeCompare(String(a.Company_Name || ""));
        }
        if (sortBy === "industry_asc") {
          return String(a.Industry || "").localeCompare(String(b.Industry || ""));
        }
        if (sortBy === "location_asc") {
          return String(a.Location || "").localeCompare(String(b.Location || ""));
        }
        return String(a.Company_Name || "").localeCompare(String(b.Company_Name || ""));
      });
  }, [companies, searchQuery, industryFilter, locationFilter, sortBy]);

  const resetFilters = () => {
    setSearchQuery("");
    setIndustryFilter("all");
    setLocationFilter("all");
  };

  return (
    <Layout
      title="Company Directory"
      requiredRole="admin"
      headerActions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inst-btn-primary px-5 py-2.5 text-[14.5px]"
        >
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          Register Company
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
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Building2 className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Total Partners</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : companies.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Layers className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Industries</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : industries.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <MapPin className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Locations</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : locations.length}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--text-secondary)]">
            <Globe className="w-[15px] h-[15px] text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
            <span>Careers Portals</span>
          </div>
          <div className="font-serif-display text-[38px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)] tabular-nums mt-3">
            {loading ? "-" : portalsCount}
          </div>
        </div>
      </div>

      {/* Unified Filter, Sort & Search Bar */}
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
            placeholder="Search company, industry, location, HR email..."
            className="inst-input py-2 pl-10 pr-3.5 text-[14.5px] rounded-xl"
          />
        </div>

        <select
          aria-label="Filter by industry"
          value={industryFilter}
          onChange={(e) => setIndustryFilter(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="all">All Industries</option>
          {industries.map((ind) => (
            <option key={ind} value={ind}>
              {ind}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by location"
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="all">All Locations</option>
          {locations.map((loc) => (
            <option key={loc} value={loc}>
              {loc}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort companies"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="inst-input w-auto py-2 pl-3.5 pr-8 text-[14.5px] rounded-xl"
        >
          <option value="name_asc">Name: A → Z</option>
          <option value="name_desc">Name: Z → A</option>
          <option value="industry_asc">Industry: A → Z</option>
          <option value="location_asc">Location: A → Z</option>
        </select>
      </div>

      {/* Company Cards Grid (Contained Desktop Scroll) */}
      <div className="lg:max-h-[60vh] lg:overflow-y-auto overscroll-y-contain pr-2">
        {loading ? (
          <CardSkeleton count={4} />
        ) : filteredCompanies.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[20px] px-6 py-12 text-center space-y-3">
            <div className="text-[14.5px] text-[var(--text-muted)]">
              {companies.length === 0
                ? "No companies registered yet"
                : "No companies match the current filters"}
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inst-btn-secondary py-1.5 px-4 text-[14px]"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredCompanies.map((c) => {
              const websiteLabel = formatWebsiteLabel(c.Website);
              return (
                <article
                  key={c.Company_ID}
                  className="bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-[20px] p-5 flex flex-col justify-between gap-4 transition-colors"
                >
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] font-serif-display text-[18px] font-medium text-[var(--text-primary)] flex items-center justify-center shrink-0">
                        {getInitial(c.Company_Name)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h3
                          title={c.Company_Name}
                          className="font-serif-display text-[21px] font-medium leading-[1.2] text-[var(--text-primary)] truncate"
                        >
                          {c.Company_Name}
                        </h3>
                        {c.Industry && (
                          <span className="inline-flex items-center bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-full px-3 py-0.5 text-[13.5px] text-[var(--text-secondary)]">
                            {c.Industry}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      title="Remove company"
                      aria-label="Remove company"
                      className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--dot-rose)]/50 text-[var(--text-muted)] hover:text-[var(--dot-rose)] flex items-center justify-center transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>

                  {/* Metadata Row */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      <span>{c.Location || "-"}</span>
                    </span>

                    {c.HR_Email ? (
                      <a
                        href={`mailto:${c.HR_Email}`}
                        className="inline-flex items-center gap-1.5 font-mono-data text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline min-w-0"
                      >
                        <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{c.HR_Email}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                        <Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>No HR email</span>
                      </span>
                    )}
                  </div>

                  {/* Footer Row */}
                  <div className="pt-3.5 border-t border-[var(--border-default)] flex items-center justify-between gap-3">
                    {c.Website ? (
                      <a
                        href={c.Website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] transition-colors min-w-0 max-w-full"
                      >
                        <Globe className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
                        <span className="truncate" title={websiteLabel}>
                          {websiteLabel}
                        </span>
                        <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                      </a>
                    ) : (
                      <span className="text-[13.5px] text-[var(--text-muted)]">
                        No website listed
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Register Company Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register Company"
        maxWidth="max-w-[460px]"
        busy={saving}
      >
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className={LABEL_CLS}>Company Name</label>
            <input
              type="text"
              required
              value={form.company_name}
              onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              className="inst-input bg-[var(--bg-elevated)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={LABEL_CLS}>Industry</label>
              <input
                type="text"
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                placeholder="FinTech, SaaS..."
                className="inst-input bg-[var(--bg-elevated)]"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Bengaluru"
                className="inst-input bg-[var(--bg-elevated)]"
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Careers URL</label>
            <input
              type="url"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://company.com/careers"
              className="inst-input bg-[var(--bg-elevated)]"
            />
          </div>
          <div>
            <label className={LABEL_CLS}>HR Email</label>
            <input
              type="email"
              value={form.hr_email}
              onChange={(e) => setForm({ ...form, hr_email: e.target.value })}
              placeholder="careers@company.com"
              className="inst-input font-mono-data bg-[var(--bg-elevated)]"
            />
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
              {saving ? "Saving..." : "Register Company"}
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
