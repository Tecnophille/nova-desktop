import { useCallback, useEffect, useRef, useState } from "react";
import {
  loadFocusHistory,
  saveFocusHistory,
  uid,
  type FocusSession,
} from "../lib/storage";

export function useFocus(onCompleted?: (session: FocusSession) => void) {
  const [history, setHistory] = useState<FocusSession[]>(() => loadFocusHistory());
  const [active, setActive] = useState<FocusSession | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const activeRef = useRef<FocusSession | null>(null);
  const onCompletedRef = useRef(onCompleted);

  useEffect(() => {
    onCompletedRef.current = onCompleted;
  }, [onCompleted]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    if (!active || paused) return;

    const tick = window.setInterval(() => {
      setRemainingSec((s) => {
        if (s <= 1) {
          window.clearInterval(tick);
          const curr = activeRef.current;
          if (curr) {
            const done: FocusSession = {
              ...curr,
              endedAt: new Date().toISOString(),
              completed: true,
            };
            setHistory((prev) => {
              const next = [done, ...prev.filter((p) => p.id !== done.id)];
              saveFocusHistory(next);
              return next;
            });
            setActive(null);
            setPaused(false);
            onCompletedRef.current?.(done);
          }
          return 0;
        }
        return s - 1;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [active?.id, paused]);

  const start = useCallback((durationMin: number, title = "Focus block", lockApp?: string | null) => {
    const session: FocusSession = {
      id: uid("focus"),
      title,
      durationMin,
      startedAt: new Date().toISOString(),
      endedAt: null,
      completed: false,
      lockApp: lockApp?.trim() || null,
    };
    setActive(session);
    setPaused(false);
    setRemainingSec(Math.max(1, Math.round(durationMin * 60)));
  }, []);

  const stop = useCallback((completed: boolean) => {
    setActive((curr) => {
      if (!curr) return null;
      const done: FocusSession = {
        ...curr,
        endedAt: new Date().toISOString(),
        completed,
      };
      setHistory((prev) => {
        const next = [done, ...prev];
        saveFocusHistory(next);
        return next;
      });
      if (completed) onCompletedRef.current?.(done);
      return null;
    });
    setPaused(false);
    setRemainingSec(0);
  }, []);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const addMinutes = useCallback((mins: number) => {
    setRemainingSec((s) => s + mins * 60);
    setActive((curr) =>
      curr ? { ...curr, durationMin: curr.durationMin + mins } : curr,
    );
  }, []);

  const rename = useCallback((title: string) => {
    const t = title.trim();
    if (!t) return;
    setActive((curr) => (curr ? { ...curr, title: t } : curr));
  }, []);

  return {
    active,
    remainingSec,
    history,
    paused,
    start,
    stop,
    togglePause,
    addMinutes,
    rename,
    isRunning: Boolean(active),
  };
}
