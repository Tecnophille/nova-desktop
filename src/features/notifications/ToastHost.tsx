import { useCallback, useEffect, useRef, useState } from "react";

/** Bottom toast — explicit dismiss, pause auto-hide on hover. */
export function ToastHost({
  toast,
  onDismiss,
}: {
  toast: { id: string; title: string; body: string } | null;
  onDismiss: () => void;
}) {
  const hovering = useRef(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!toast || paused) return;
    const t = window.setTimeout(() => {
      if (!hovering.current) onDismiss();
    }, 5200);
    return () => window.clearTimeout(t);
  }, [toast, onDismiss, paused]);

  if (!toast) return null;

  return (
    <div
      className="toast"
      role="status"
      onMouseEnter={() => {
        hovering.current = true;
        setPaused(true);
      }}
      onMouseLeave={() => {
        hovering.current = false;
        setPaused(false);
      }}
    >
      <div className="toast-copy">
        <strong>{toast.title}</strong>
        <span>{toast.body}</span>
      </div>
      <button type="button" className="toast-close" aria-label="Close notification" onClick={onDismiss}>
        Close
      </button>
    </div>
  );
}

export function useToastBridge() {
  const [toast, setToast] = useState<{ id: string; title: string; body: string } | null>(
    null,
  );
  const showToast = useCallback((title: string, body: string) => {
    setToast({ id: crypto.randomUUID(), title, body });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  return { toast, showToast, dismissToast };
}
