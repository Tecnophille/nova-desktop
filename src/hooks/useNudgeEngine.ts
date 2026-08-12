import { useCallback, useEffect, useRef, useState } from "react";
import {
  evaluateLimits,
  extendSoft,
  markNudgeShown,
  unlockHard,
  type EvaluationHit,
} from "../lib/limits";
import {
  loadNudgeRuntime,
  loadSchedulePrefs,
  saveNudgeRuntime,
  type ActiveNudge,
  type AppLimit,
  type NudgeRuntime,
} from "../lib/storage";
import type { TodaySummary } from "../lib/native";

export function useNudgeEngine(opts: {
  limits: AppLimit[];
  summary: TodaySummary | null;
  focusActive: boolean;
  sessionMins?: number;
  onNotify?: (title: string, body: string) => void;
}) {
  const [active, setActive] = useState<ActiveNudge | null>(null);
  const [runtime, setRuntime] = useState<NudgeRuntime>(() => loadNudgeRuntime());
  const prefs = useRef(loadSchedulePrefs());
  const shownIds = useRef(new Set<string>());
  const onNotifyRef = useRef(opts.onNotify);
  onNotifyRef.current = opts.onNotify;

  const persistRuntime = useCallback((next: NudgeRuntime) => {
    setRuntime(next);
    saveNudgeRuntime(next);
  }, []);

  useEffect(() => {
    if (active) return;
    prefs.current = loadSchedulePrefs();
    const hit = evaluateLimits({
      limits: opts.limits,
      summary: opts.summary,
      prefs: prefs.current,
      focusActive: opts.focusActive,
      runtime,
      sessionMins: opts.sessionMins,
    });
    if (!hit) return;

    const dedupe = `${hit.limit.id}:${hit.kind}:${hit.level}:${hit.trigger}`;
    if (shownIds.current.has(dedupe)) return;
    shownIds.current.add(dedupe);
    window.setTimeout(() => shownIds.current.delete(dedupe), 60_000);

    const nudge: ActiveNudge = {
      id: `nudge-${crypto.randomUUID()}`,
      limitId: hit.limit.id,
      target: hit.limit.target,
      label: hit.limit.label,
      kind: hit.kind,
      level: hit.level,
      title: hit.title,
      body: hit.body,
      trigger: hit.trigger,
      createdAt: new Date().toISOString(),
      usedMins: hit.usedMins,
      softMins: hit.softMins,
      hardMins: hit.hardMins,
    };
    persistRuntime(markNudgeShown(runtime, hit));
    setActive(nudge);
    onNotifyRef.current?.(nudge.title, nudge.body);
  }, [opts.limits, opts.summary, opts.focusActive, opts.sessionMins, runtime, active, persistRuntime]);

  const dismiss = useCallback(() => setActive(null), []);

  const snoozeFive = useCallback(() => {
    if (!active) return;
    persistRuntime(extendSoft(runtime, active.limitId, 5));
    setActive(null);
  }, [active, persistRuntime, runtime]);

  const hardUnlock = useCallback(
    (reason: string) => {
      if (!active || active.kind !== "hard") return;
      if (reason.trim().length < 3) return false;
      persistRuntime(unlockHard(runtime, active.limitId, 15));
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

export type { EvaluationHit };
