import { useRef, useState } from "react";
import { Mail, Trash2, Upload } from "lucide-react";
import Modal from "./Modal";
import UserAvatar from "./UserAvatar";
import api, { updateStoredUser } from "../api";
import { useToast } from "../context/ToastContext";

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ACCEPTED_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

function validateClientPhoto(file) {
  if (!file) return "Select an image file to upload.";
  const hasValidType = !file.type || ACCEPTED_TYPES.has(file.type.toLowerCase());
  const hasValidExt = ACCEPTED_EXT_RE.test(file.name || "");
  if (!hasValidType || !hasValidExt) {
    return "Please choose a JPG, PNG, or WebP image.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "Image exceeds the 2 MB limit.";
  }
  return null;
}

export default function AdminProfileModal({ open, user, onClose }) {
  const toast = useToast();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  const facultyId = user && user.Faculty_ID;
  const isEnvAdmin = !facultyId;
  const adminRole = String((user && user.Admin_Role) || "COORDINATOR").toUpperCase();
  const isSuperAdmin = adminRole === "SUPER_ADMIN";
  const branches = Array.isArray(user && user.assigned_branches)
    ? user.assigned_branches
    : String((user && user.Assigned_Branches) || (user && user.Dept) || "")
        .split(",")
        .map((b) => b.trim())
        .filter(Boolean);
  const hasPhoto = Boolean(user && user.has_photo);
  const photoVersion = (user && user.photo_updated_at) || "";
  const busy = uploading || removing;

  const handleFileChange = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || uploading || removing) return;
    setError("");

    const validationError = validateClientPhoto(file);
    if (validationError) {
      setError(validationError);
      toast.error(validationError);
      return;
    }

    setUploading(true);
    try {
      const res = await api.uploadAdminPhoto(file);
      const data = (res && res.data) || {};
      updateStoredUser("admin", {
        has_photo: Boolean(data.has_photo),
        photo_updated_at: data.photo_updated_at || null,
        photo_url: data.photo_url || null,
      });
      toast.success("Profile photo updated.");
    } catch (err) {
      const msg = err.message || "Failed to upload profile photo.";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    setError("");
    setRemoving(true);
    try {
      await api.deleteAdminPhoto();
      updateStoredUser("admin", {
        has_photo: false,
        photo_updated_at: null,
        photo_url: null,
      });
      toast.success("Profile photo removed.");
    } catch (err) {
      const msg = err.message || "Failed to remove profile photo.";
      setError(msg);
      toast.error(msg);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Profile & Photo"
      maxWidth="max-w-[500px]"
      busy={busy}
    >
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
          <UserAvatar
            kind="admin"
            id={facultyId}
            name={user && user.Name}
            hasPhoto={hasPhoto}
            photoVersion={photoVersion}
            size="lg"
            className="border-[var(--border-strong)]"
          />

          <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
            <div>
              <h4 className="font-serif-display text-[24px] font-medium leading-tight text-[var(--text-primary)] truncate">
                {(user && user.Name) || "Admin"}
              </h4>
              {user && user.Email && (
                <div className="mt-1 inline-flex items-center gap-1.5 text-[14px] text-[var(--text-secondary)] max-w-full">
                  <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                  <span className="truncate" title={user.Email}>
                    {user.Email}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[12.5px] font-medium text-[var(--text-primary)]">
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isSuperAdmin
                      ? "var(--brand-terracotta)"
                      : "var(--dot-sage)",
                  }}
                />
                {isSuperAdmin ? "Super Admin" : "Coordinator"}
              </span>

              {isSuperAdmin ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[12.5px] text-[var(--text-secondary)]">
                  All Branches
                </span>
              ) : (
                branches.map((branch) => (
                  <span
                    key={branch}
                    className="font-mono-data px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[12.5px] text-[var(--text-secondary)]"
                  >
                    {branch}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--border-default)] space-y-3">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] border-l-2 border-l-[var(--dot-rose)] text-[13.5px] text-[var(--text-primary)]">
              {error}
            </div>
          )}

          {isEnvAdmin ? (
            <p className="text-[13.5px] text-[var(--text-muted)]">
              Profile photo upload is not available for the env-admin session.
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-[var(--text-muted)]">
                JPG, PNG, or WebP. Max 2 MB.
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  disabled={busy}
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                {hasPhoto && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRemove}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[14px] font-medium text-[var(--danger-text)] disabled:opacity-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {removing ? "Removing..." : "Remove"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                  className="inst-btn-primary rounded-full px-4 py-2 text-[14px]"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {uploading ? "Uploading..." : hasPhoto ? "Change Photo" : "Upload Photo"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
