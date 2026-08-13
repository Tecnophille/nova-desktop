import type { TodaySummary } from "./native";
import type { AppLimit, FocusSession, Task } from "./storage";
import { limitsForContext } from "./limits";
import { recentLedgerLines } from "./ledger";
import { voiceLabel } from "./personality";

export type LlmContextPayload = {
  date: string;
  platform_data_level: "full" | "partial" | "none";
  today: {
    totalMins: number;
    deepWorkShare: number;
    topApps: { label: string; mins: number }[];
    afterHoursMins: number;
    pickups: number;
  };
  baseline: { deepWorkShare: number; trend: "above" | "aligned" | "below" } | null;
  limits: { target: string; mode: string; dailyMins: number; usedMins: number }[];
  tasks: { open: number; top: string[] };
  focus: { todaySessions: number; active: boolean };
  personality: string;
  recentLedger: string[];
};

export function assembleDesktopContext(opts: {
  summary: TodaySummary | null;
  tasks: Task[];
  focusHistory: FocusSession[];
  activeFocus: boolean;
  personality?: string | null;
  limits?: AppLimit[];
}): LlmContextPayload {
  const day = opts.summary;
  const totalMs = day?.totalMs ?? 0;
  const deepMs =
    day?.byCategory.find((c) => c.categoryId === "deep_work")?.durationMs ?? 0;
  const afterMs =
    day?.byCategory.find((c) => c.categoryId === "entertainment")?.durationMs ?? 0;
  const openTasks = opts.tasks.filter((t) => t.status !== "done");
  const d = new Date();
  const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todaySessions = opts.focusHistory.filter(
    (s) => s.completed && s.startedAt.slice(0, 10) === todayKey,
  ).length;

  return {
    date: day?.dateKey ?? todayKey,
    platform_data_level: day && day.totalMs > 0 ? "partial" : "none",
    today: {
      totalMins: Math.round(totalMs / 60_000),
      deepWorkShare: totalMs > 0 ? Number((deepMs / totalMs).toFixed(2)) : 0,
      topApps: (day?.byApp ?? []).slice(0, 5).map((a) => ({
        label: (a.displayName ?? a.appKey ?? "App").slice(0, 40),
        mins: Math.round(a.durationMs / 60_000),
      })),
      afterHoursMins: Math.round(afterMs / 60_000),
      pickups: day?.byApp.length ?? 0,
    },
    baseline: null,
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
      ...recentLedgerLines(6),
    ].slice(0, 8),
  };
}
