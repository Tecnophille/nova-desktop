import { useCallback, useState } from "react";
import {
  loadLimits,
  saveLimits,
  uid,
  type AppLimit,
  type EnforcementMode,
  type LimitSchedule,
  type LimitTargetKind,
} from "../lib/storage";
import { defaultHardMins } from "../lib/limits";

export function useLimits() {
  const [limits, setLimits] = useState<AppLimit[]>(() => loadLimits());

  const persist = useCallback((next: AppLimit[]) => {
    setLimits(next);
    saveLimits(next);
  }, []);

  const add = useCallback(
    (input: {
      kind: LimitTargetKind;
      target: string;
      label: string;
      softDailyMins: number;
      mode?: EnforcementMode;
      schedule?: LimitSchedule;
      sessionMins?: number;
      isPro?: boolean;
    }) => {
      const soft = Math.max(5, Math.round(input.softDailyMins));
      const mode = !input.isPro && input.mode === "hard" ? "soft" : (input.mode ?? "soft");
      const limit: AppLimit = {
        id: uid("limit"),
        kind: input.kind,
        target: input.target,
        label: input.label,
        softDailyMins: soft,
        hardDailyMins: defaultHardMins(soft),
        sessionMins: input.sessionMins,
        mode,
        enabled: true,
        schedule: input.schedule ?? "always",
      };
      let next = limits.filter((l) => !(l.kind === limit.kind && l.target === limit.target));
      // Free: keep a single soft limit
      if (!input.isPro) {
        next = [];
      }
      persist([limit, ...next]);
    },
    [limits, persist],
  );

  const update = useCallback(
    (id: string, patch: Partial<AppLimit>) => {
      persist(limits.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    },
    [limits, persist],
  );

  const remove = useCallback(
    (id: string) => {
      persist(limits.filter((l) => l.id !== id));
    },
    [limits, persist],
  );

  return { limits, add, update, remove };
}
