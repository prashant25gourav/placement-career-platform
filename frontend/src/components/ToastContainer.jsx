import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

const TOAST_STYLES = {
  success: {
    border: "var(--dot-sage)",
    icon: CheckCircle2,
    iconColor: "var(--dot-sage)",
  },
  error: {
    border: "var(--dot-rose)",
    icon: XCircle,
    iconColor: "var(--dot-rose)",
  },
  warning: {
    border: "var(--dot-ochre)",
    icon: AlertTriangle,
    iconColor: "var(--dot-ochre)",
  },
  info: {
    border: "var(--brand-terracotta)",
    icon: Info,
    iconColor: "var(--brand-terracotta)",
  },
};

export default function ToastContainer({ toasts, onDismiss }) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 w-[calc(100vw-2.5rem)] max-w-[380px] pointer-events-none"
    >
      {toasts &&
        toasts.map((item) => {
        const meta = TOAST_STYLES[item.type] || TOAST_STYLES.info;
        const Icon = meta.icon;
        return (
          <div
            key={item.id}
            role={item.type === "error" ? "alert" : "status"}
            className="pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)]"
            style={{
              borderLeftWidth: "3px",
              borderLeftColor: meta.border,
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.22)",
            }}
          >
            <Icon
              className="w-[18px] h-[18px] shrink-0 mt-0.5"
              strokeWidth={1.75}
              style={{ color: meta.iconColor }}
            />
            <div className="flex-1 min-w-0 text-[14.5px] leading-snug text-[var(--text-primary)] break-words">
              {item.message}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              aria-label="Dismiss notification"
              className="shrink-0 p-0.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
