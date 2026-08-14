import { useCallback, useState } from "react";
import {
  loadLimits,
  saveLimits,
  uid,
  type AppLimit,
  type EnforcementMode,
  type LimitSchedule,
  type LimitTargetKind,
  type LockScope,
} from "../lib/storage";
import { defaultHardMins } from "../lib/limits";

export type AddLimitResult =
  | { ok: true; limit: AppLimit }
  | { ok: false; code: "free-cap"; existingLabel: string };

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
      lockScope?: LockScope;
      untilDate?: string;
      isPro?: boolean;
    }): AddLimitResult => {
      const soft = Math.max(5, Math.round(input.softDailyMins));
      const mode = !input.isPro && input.mode === "hard" ? "soft" : (input.mode ?? "soft");
      let lockScope = input.lockScope ?? "minutes";
      if (mode !== "hard" || !input.isPro) lockScope = "minutes";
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
        lockScope,
        untilDate: lockScope === "until" ? input.untilDate : undefined,
      };

      const same = limits.find((l) => l.kind === limit.kind && l.target === limit.target);
      if (same) {
        const updated = { ...same, ...limit, id: same.id };
        persist(limits.map((l) => (l.id === same.id ? updated : l)));
        return { ok: true, limit: updated };
      }

      if (!input.isPro) {
        const existing = limits.find((l) => l.enabled && l.mode !== "off");
        if (existing) {
          return { ok: false, code: "free-cap", existingLabel: existing.label };
        }
      }

      persist([limit, ...limits]);
      return { ok: true, limit };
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
