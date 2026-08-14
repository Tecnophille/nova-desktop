import type {
  ActiveNudge,
  AppLimit,
  LimitSchedule,
  NudgeRuntime,
  SchedulePrefs,
  SoftEscalationLevel,
} from "./storage";
import type { TodaySummary } from "./native";

const MAX_SOFT_PER_DAY = 3;
const COOLDOWN_MS = 45 * 60_000;
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function hhmmToMinutes(hhmm: string | null | undefined, fallback: number): number {
  if (!hhmm || typeof hhmm !== "string") return fallback;
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h)) return fallback;
  return (h ?? 0) * 60 + (m ?? 0);
}

function toMinutes(hhmm: string | null | undefined, fallback: number): number {
  return hhmmToMinutes(hhmm, fallback);
}

export function nowMinutes(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

export function isSleepSilent(prefs: SchedulePrefs, now = new Date()): boolean {
  const mins = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(prefs.sleepStartTime, 22 * 60);
  const end = toMinutes(prefs.sleepEndTime, 7 * 60);
  if (start === end) return false;
  if (start < end) return mins >= start && mins < end;
  return mins >= start || mins < end;
}

/** Past work end and not yet in the sleep-silence window. */
export function isEveningNow(prefs: SchedulePrefs, now = new Date()): boolean {
  if (isSleepSilent(prefs, now)) return false;
  return nowMinutes(now) >= toMinutes(prefs.workEndTime, 17 * 60);
}

export function isLimitActiveNow(
  schedule: LimitSchedule | undefined,
  prefs: SchedulePrefs,
  now = new Date(),
): boolean {
  const resolved = schedule ?? "always";
  if (resolved === "always") return true;
  const day = now.getDay();
  if (resolved === "weekdays") return day >= 1 && day <= 5;

  const mins = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(prefs.workEndTime, 17 * 60);
  const end = toMinutes(prefs.sleepStartTime, 22 * 60);
  if (start <= end) return mins >= start && mins < end;
  return mins >= start || mins < end;
}

export function escalationForProgress(progress: number): SoftEscalationLevel {
  if (progress < 0.8) return 0;
  if (progress < 1) return 1;
  if (progress < 1.25) return 2;
  return 3;
}

export function defaultHardMins(softMins: number): number {
  return Math.round(softMins * 1.5);
}

function usedMsForLimit(limit: AppLimit, summary: TodaySummary | null): number {
  if (!summary) return 0;
  if (limit.kind === "category") {
    return summary.byCategory.find((c) => c.categoryId === limit.target)?.durationMs ?? 0;
  }
  const row = summary.byApp.find(
    (a) =>
      a.appKey.toLowerCase() === limit.target.toLowerCase() ||
      a.displayName.toLowerCase() === limit.label.toLowerCase(),
  );
  return row?.durationMs ?? 0;
}

function matchesForeground(limit: AppLimit, summary: TodaySummary | null): boolean {
  if (!summary?.currentApp) return false;
  const cur = summary.currentApp.toLowerCase();
  if (limit.kind === "app") {
    return (
      cur.includes(limit.label.toLowerCase()) ||
      cur.includes(limit.target.toLowerCase()) ||
      summary.byApp.some(
        (a) =>
          a.displayName === summary.currentApp &&
          a.appKey.toLowerCase() === limit.target.toLowerCase(),
      )
    );
  }
  const top = summary.byApp.find((a) => a.displayName === summary.currentApp);
  return top?.categoryId === limit.target;
}

function softCopy(
  level: SoftEscalationLevel,
  label: string,
  usedMins: number,
  softMins: number,
): { title: string; body: string } {
  const weekday = WEEKDAY[new Date().getDay()] ?? "weekday";
  if (level === 1) {
    return {
      title: "Getting close",
      body: `You've spent ${usedMins} min on ${label} — near your ${softMins} min soft limit for a ${weekday}. Still want to keep going?`,
    };
  }
  if (level === 2) {
    return {
      title: "Soft limit crossed",
      body: `You've spent ${usedMins} min on ${label}, past your ${softMins} min soft limit. Still want to keep going?`,
    };
  }
  return {
    title: "Still here",
    body: `${label} has ${usedMins} min today — well past your ${softMins} min soft limit. Close for now, or take five more minutes?`,
  };
}

export type EvaluationHit = {
  limit: AppLimit;
  kind: "soft" | "hard";
  level: SoftEscalationLevel;
  trigger: ActiveNudge["trigger"];
  usedMins: number;
  softMins: number;
  hardMins: number;
  title: string;
  body: string;
};

/**
 * Evaluate limits against live desktop capture.
 * Soft never auto-promotes to hard — hard only when mode is hard and threshold crossed.
 */
export function evaluateLimits(opts: {
  limits: AppLimit[];
  summary: TodaySummary | null;
  prefs: SchedulePrefs;
  focusActive: boolean;
  runtime: NudgeRuntime;
  sessionApp?: string | null;
  sessionMins?: number;
  now?: Date;
}): EvaluationHit | null {
  const now = opts.now ?? new Date();
  if (isSleepSilent(opts.prefs, now)) return null;

  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const softToday = opts.runtime.softCountByDay[dateKey] ?? 0;

  let bestSoft: EvaluationHit | null = null;
  let hardHit: EvaluationHit | null = null;

  for (const limit of opts.limits) {
    if (!limit.enabled || limit.mode === "off") continue;
    if (!isLimitActiveNow(limit.schedule, opts.prefs, now)) continue;

    const extendUntil = opts.runtime.softExtendUntil[limit.id];
    if (extendUntil && Date.parse(extendUntil) > now.getTime()) continue;

    const unlockUntil = opts.runtime.hardUnlockUntil[limit.id];
    const hardUnlocked = unlockUntil && Date.parse(unlockUntil) > now.getTime();

    const usedMs = usedMsForLimit(limit, opts.summary);
    const usedMins = Math.round(usedMs / 60_000);
    const softMins = Math.max(1, limit.softDailyMins);
    const hardMins = Math.max(softMins, limit.hardDailyMins ?? defaultHardMins(softMins));
    const progress = usedMs / (softMins * 60_000);
    let level = escalationForProgress(progress);
    let trigger: ActiveNudge["trigger"] = "daily";

    const onTarget = matchesForeground(limit, opts.summary);
    if (opts.focusActive && onTarget && level < 2) {
      level = 2;
      trigger = "focus_gate";
    }

    // Session stretch (continuous use) — soft level 2
    const sessionLimit = limit.sessionMins ?? 0;
    if (
      sessionLimit > 0 &&
      (opts.sessionMins ?? 0) >= sessionLimit &&
      onTarget
    ) {
      level = Math.max(level, 2) as SoftEscalationLevel;
      trigger = "session";
    }

    const softKey = `${limit.id}:soft:${level}:${trigger}`;
    const lastSoft = opts.runtime.lastShown[softKey];
    const softCooled = !lastSoft || now.getTime() - Date.parse(lastSoft) >= COOLDOWN_MS;

    if (level >= 1 && softCooled && softToday < MAX_SOFT_PER_DAY) {
      const copy =
        trigger === "session"
          ? {
              title: "Long stretch",
              body: `You've been on ${limit.label} for ${opts.sessionMins} min straight (session limit ${sessionLimit} min). Still want to keep going?`,
            }
          : softCopy(level, limit.label, usedMins, softMins);
      const hit: EvaluationHit = {
        limit,
        kind: "soft",
        level,
        trigger,
        usedMins: trigger === "session" ? (opts.sessionMins ?? usedMins) : usedMins,
        softMins: trigger === "session" ? sessionLimit : softMins,
        hardMins,
        ...copy,
      };
      if (!bestSoft || hit.level > bestSoft.level) bestSoft = hit;
    }

    if (limit.mode === "hard" && !hardUnlocked) {
      const hardKey = `${limit.id}:hard`;
      const lastHard = opts.runtime.lastShown[hardKey];
      const hardCooled = !lastHard || now.getTime() - Date.parse(lastHard) >= COOLDOWN_MS;
      const crossedHard = usedMins >= hardMins || (hardMins === 0 && onTarget);
      const focusHard = opts.focusActive && onTarget;
      const sessionHard = sessionLimit > 0 && (opts.sessionMins ?? 0) >= sessionLimit && onTarget;
      const calendarLock =
        limit.lockScope === "today" ||
        (limit.lockScope === "until" && Boolean(limit.untilDate) && dateKey <= limit.untilDate!);
      if ((crossedHard || focusHard || sessionHard || calendarLock) && hardCooled && onTarget) {
        hardHit = {
          limit,
          kind: "hard",
          level: 3,
          trigger: focusHard ? "focus_gate" : sessionHard ? "session" : "daily",
          usedMins,
          softMins,
          hardMins,
          title: "Hard limit",
          body: focusHard
            ? `${limit.label} is paused while you focus elsewhere. Unlock 15 minutes with a reason, or stay off it.`
            : calendarLock && limit.lockScope === "until" && limit.untilDate
              ? `${limit.label} is paused until ${limit.untilDate}. Opening it again pauses it. Unlock 15 minutes with a reason.`
              : calendarLock && limit.lockScope === "today"
                ? `${limit.label} is paused for the rest of today. Opening it again pauses it. Unlock 15 minutes with a reason.`
                : `You've used ${usedMins} min on ${limit.label}. The app is paused. Unlock 15 minutes with a reason, or start focus.`,
        };
      }
    }
  }

  return hardHit ?? bestSoft;
}

export function markNudgeShown(runtime: NudgeRuntime, hit: EvaluationHit): NudgeRuntime {
  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const key =
    hit.kind === "hard"
      ? `${hit.limit.id}:hard`
      : `${hit.limit.id}:soft:${hit.level}:${hit.trigger}`;
  const next: NudgeRuntime = {
    ...runtime,
    lastShown: { ...runtime.lastShown, [key]: now.toISOString() },
    softCountByDay: { ...runtime.softCountByDay },
  };
  if (hit.kind === "soft") {
    next.softCountByDay[dateKey] = (next.softCountByDay[dateKey] ?? 0) + 1;
  }
  return next;
}

export function extendSoft(runtime: NudgeRuntime, limitId: string, minutes = 5): NudgeRuntime {
  return {
    ...runtime,
    softExtendUntil: {
      ...runtime.softExtendUntil,
      [limitId]: new Date(Date.now() + minutes * 60_000).toISOString(),
    },
  };
}

export function unlockHard(runtime: NudgeRuntime, limitId: string, minutes = 15): NudgeRuntime {
  return {
    ...runtime,
    hardUnlockUntil: {
      ...runtime.hardUnlockUntil,
      [limitId]: new Date(Date.now() + minutes * 60_000).toISOString(),
    },
  };
}

export function limitsForContext(limits: AppLimit[], summary: TodaySummary | null) {
  return limits
    .filter((l) => l.enabled && l.mode !== "off")
    .map((l) => ({
      target: l.label,
      mode: l.mode,
      dailyMins: l.softDailyMins,
      usedMins: Math.round(usedMsForLimit(l, summary) / 60_000),
    }));
}

export const CATEGORY_PRESETS: Array<{ target: string; label: string; softDailyMins: number }> = [
  { target: "browser", label: "Browsers", softDailyMins: 90 },
  { target: "entertainment", label: "Entertainment", softDailyMins: 45 },
  { target: "communication", label: "Chat & meetings", softDailyMins: 120 },
];

export const APP_PRESETS: Array<{ target: string; label: string; softDailyMins: number }> = [
  { target: "chrome", label: "Chrome", softDailyMins: 60 },
  { target: "msedge", label: "Edge", softDailyMins: 60 },
  { target: "discord", label: "Discord", softDailyMins: 45 },
  { target: "spotify", label: "Spotify", softDailyMins: 90 },
  { target: "steam", label: "Steam", softDailyMins: 30 },
  { target: "clickup", label: "ClickUp", softDailyMins: 90 },
  { target: "slack", label: "Slack", softDailyMins: 90 },
  { target: "whatsapp", label: "WhatsApp", softDailyMins: 45 },
  { target: "notion", label: "Notion", softDailyMins: 90 },
  { target: "cursor", label: "Cursor", softDailyMins: 240 },
];
