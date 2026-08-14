import { useCallback, useEffect, useRef, useState } from "react";
import { extendSoft, unlockHard } from "../lib/limits";
import {
  agentExtendSoft,
  agentUnlockHard,
  fetchNudgeRuntime,
  onNudgeHit,
  onNudgeRuntime,
  syncNudgeSnapshot,
} from "../lib/nudgeAgent";
import {
  loadNudgeRuntime,
  loadSchedulePrefs,
  saveNudgeRuntime,
  type ActiveNudge,
  type AppLimit,
  type NudgeRuntime,
} from "../lib/storage";

export function useNudgeEngine(opts: {
  limits: AppLimit[];
  focusActive: boolean;
  focusLockApp?: string | null;
  onNotify?: (title: string, body: string) => void;
}) {
  const [active, setActive] = useState<ActiveNudge | null>(null);
  const [runtime, setRuntime] = useState<NudgeRuntime>(() => loadNudgeRuntime());
  const onNotifyRef = useRef(opts.onNotify);
  onNotifyRef.current = opts.onNotify;
  const shownIds = useRef(new Set<string>());

  const persistRuntime = useCallback((next: NudgeRuntime) => {
    setRuntime(next);
    saveNudgeRuntime(next);
  }, []);

  useEffect(() => {
    void fetchNudgeRuntime().then((next) => {
      if (next) persistRuntime(next);
    });
  }, [persistRuntime]);

  useEffect(() => {
    void syncNudgeSnapshot({
      limits: opts.limits,
      prefs: loadSchedulePrefs(),
      focusActive: opts.focusActive,
      focusLockApp: opts.focusLockApp ?? null,
      runtime,
    });
  }, [opts.limits, opts.focusActive, opts.focusLockApp, runtime]);

  useEffect(() => {
    let unlistenHit: (() => void) | undefined;
    let unlistenRt: (() => void) | undefined;
    void onNudgeHit((payload) => {
      if (payload.runtime) persistRuntime(payload.runtime);
      const dedupe = `${payload.nudge.limitId}:${payload.nudge.kind}:${payload.nudge.level}:${payload.nudge.trigger}`;
      if (shownIds.current.has(dedupe)) return;
      shownIds.current.add(dedupe);
      window.setTimeout(() => shownIds.current.delete(dedupe), 60_000);
      setActive(payload.nudge);
      onNotifyRef.current?.(payload.nudge.title, payload.nudge.body);
    }).then((fn) => {
      unlistenHit = fn;
    });
    void onNudgeRuntime((next) => persistRuntime(next)).then((fn) => {
      unlistenRt = fn;
    });
    return () => {
      unlistenHit?.();
      unlistenRt?.();
    };
  }, [persistRuntime]);

  const dismiss = useCallback(() => setActive(null), []);

  const snoozeFive = useCallback(() => {
    if (!active) return;
    persistRuntime(extendSoft(runtime, active.limitId, 5));
    void agentExtendSoft(active.limitId);
    setActive(null);
  }, [active, persistRuntime, runtime]);

  const hardUnlock = useCallback(
    (reason: string) => {
      if (!active || active.kind !== "hard") return false;
      if (reason.trim().length < 3) return false;
      persistRuntime(unlockHard(runtime, active.limitId, 15));
      void agentUnlockHard(active.limitId);
      setActive(null);
      return true;
    },
    [active, persistRuntime, runtime],
  );

  return {
    active,
    dismiss,
    snoozeFive,
    hardUnlock,
    runtime,
  };
}
