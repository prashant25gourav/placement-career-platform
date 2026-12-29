import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import ToastContainer from "../components/ToastContainer";

const ToastContext = createContext(null);

const DEFAULT_DURATION_MS = 4000;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const counterRef = useRef(0);

  const removeToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (message, type = "success", duration = DEFAULT_DURATION_MS) => {
      if (!message) return null;
      counterRef.current += 1;
      const id = `toast-${Date.now()}-${counterRef.current}`;
      const normalizedType = ["success", "error", "warning", "info"].includes(type)
        ? type
        : "info";
      setToasts((prev) => [...prev.slice(-4), { id, message: String(message), type: normalizedType }]);
      if (duration > 0) {
        const timer = setTimeout(() => removeToast(id), duration);
        timersRef.current.set(id, timer);
      }
      return id;
    },
    [removeToast]
  );

  const value = useMemo(
    () => ({
      toast: {
        success: (msg, duration) => addToast(msg, "success", duration),
        error: (msg, duration) => addToast(msg, "error", duration),
        warning: (msg, duration) => addToast(msg, "warning", duration),
        info: (msg, duration) => addToast(msg, "info", duration),
        dismiss: removeToast,
      },
    }),
    [addToast, removeToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx.toast;
}
