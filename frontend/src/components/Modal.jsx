import React, { useEffect, useId } from "react";
import { X } from "lucide-react";

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = "max-w-[460px]",
  busy = false,
  headerRight,
  noBodyPadding = false,
  children,
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget && !busy) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-start sm:items-center justify-center p-4 overflow-y-auto"
      onClick={handleBackdropClick}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`inst-card w-full ${maxWidth} max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id={titleId}
              title={typeof title === "string" ? title : undefined}
              className="font-serif-display text-[21px] font-medium leading-[1.25] text-[var(--text-primary)] truncate"
            >
              {title}
            </h3>
            {subtitle && (
              <p className="font-mono-data text-xs text-[var(--text-muted)] mt-0.5 tracking-[0.03em]">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={() => !busy && onClose()}
              disabled={busy}
              aria-label="Close dialog"
              className="p-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className={`overflow-y-auto flex-1 ${noBodyPadding ? "" : "p-5"}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
