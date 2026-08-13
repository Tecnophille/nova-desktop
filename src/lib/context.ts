import type { TodaySummary, WeekDay } from "./native";
import type { AppLimit, FocusSession, Task } from "./storage";
import { limitsForContext } from "./limits";
import { recentLedgerLines } from "./ledger";
import { voiceLabel } from "./personality";

export type LlmContextPayload = {
  date: string;
  platform_data_level: "full" | "partial" | "none";
  occupation?: string;
  workHours?: { start: string; end: string };
  today: {
    totalMins: number;
    deepWorkShare: number;
    topApps: { label: string; mins: number }[];
    distinctApps: number;
    sessionMins?: number;
  };
  baseline: { deepWorkShare: number; trend: "above" | "aligned" | "below" } | null;
  limits: { target: string; mode: string; dailyMins: number; usedMins: number }[];
  tasks: { open: number; top: string[] };
  focus: { todaySessions: number; active: boolean };
  personality: string;
  recentLedger: string[];
};

export type DesktopContextOpts = {
  summary: TodaySummary | null;
  tasks: Task[];
  focusHistory: FocusSession[];
  activeFocus: boolean;
  personality?: string | null;
  limits?: AppLimit[];
  occupation?: string | null;
  workStartTime?: string | null;
  workEndTime?: string | null;
  sessionMins?: number;
  week?: WeekDay[];
};

function baselineFromWeek(week: WeekDay[] | undefined, todayShare: number) {
  if (!week || week.length < 3) return null;
  const prior = week.slice(0, -1).filter((d) => d.totalMs >= 20 * 60_000);
  if (prior.length < 2) return null;
  const avg =
    prior.reduce((n, d) => n + (d.totalMs > 0 ? d.deepMs / d.totalMs : 0), 0) / prior.length;
  const delta = todayShare - avg;
  return {
    deepWorkShare: Number(avg.toFixed(2)),
    trend: (delta > 0.08 ? "above" : delta < -0.08 ? "below" : "aligned") as
      | "above"
      | "aligned"
      | "below",
  };
}

export function assembleDesktopContext(opts: DesktopContextOpts): LlmContextPayload {
  const day = opts.summary;
  const totalMs = day?.totalMs ?? 0;
  const deepMs = day?.byCategory.find((c) => c.categoryId === "deep_work")?.durationMs ?? 0;
  const deepShare = totalMs > 0 ? Number((deepMs / totalMs).toFixed(2)) : 0;
  const openTasks = opts.tasks.filter((t) => t.status !== "done");
  const d = new Date();
  const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todaySessions = opts.focusHistory.filter(
    (s) => s.completed && s.startedAt.slice(0, 10) === todayKey,
  ).length;
  const occupation = (opts.occupation ?? "").trim();
  const workStart = (opts.workStartTime ?? "").trim();
  const workEnd = (opts.workEndTime ?? "").trim();
  const hasDay = Boolean(day && totalMs > 0);
  const fullDay = hasDay && totalMs >= 10 * 60_000 && (day?.byApp.length ?? 0) > 0;

  return {
    date: day?.dateKey ?? todayKey,
    platform_data_level: fullDay ? "full" : hasDay ? "partial" : "none",
    occupation: occupation || undefined,
    workHours:
      workStart || workEnd
        ? { start: workStart || "09:00", end: workEnd || "17:00" }
        : undefined,
    today: {
      totalMins: Math.round(totalMs / 60_000),
      deepWorkShare: deepShare,
      topApps: (day?.byApp ?? []).slice(0, 5).map((a) => ({
        label: (a.displayName ?? a.appKey ?? "App").slice(0, 40),
        mins: Math.round(a.durationMs / 60_000),
      })),
      distinctApps: day?.byApp.length ?? 0,
      sessionMins: opts.sessionMins,
    },
    baseline: baselineFromWeek(opts.week, deepShare),
    limits: limitsForContext(opts.limits ?? [], day),
    tasks: {
      open: openTasks.length,
      top: openTasks.slice(0, 4).map((t) => (t.title ?? "").slice(0, 60)),
    },
    focus: {
      todaySessions,
      active: opts.activeFocus,
    },
    personality: voiceLabel(opts.personality).toLowerCase() + "_coach",
    recentLedger: [
      ...(day?.currentApp ? [`Foreground: ${day.currentApp}`] : []),
      ...(occupation ? [`Occupation: ${occupation}`] : []),
      ...recentLedgerLines(6),
    ].slice(0, 8),
  };
}
