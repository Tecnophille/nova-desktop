import { formatDuration, type TodaySummary, type WeekDay } from "./native";
import type { AppLimit } from "./storage";

export type Insight = {
  id: string;
  title: string;
  body: string;
  metricLabel: string;
  metricValue: string;
  action: "limits" | "focus" | "coach" | "report" | null;
  actionLabel?: string;
  tone: "soft" | "warn" | "ok";
};

const DISTRACTORS = new Set(["browser", "entertainment"]);

export function buildInsights(summary: TodaySummary | null, limits: AppLimit[]): Insight[] {
  if (!summary || summary.totalMs <= 0) {
    return [
      {
        id: "empty",
        title: "Waiting for activity",
        body: "Use this PC as usual. After a few minutes, Nova will show where time went.",
        metricLabel: "Today",
        metricValue: "0m",
        action: null,
        tone: "soft",
      },
    ];
  }

  const out: Insight[] = [];
  const topDistractor = summary.byApp.find((a) => DISTRACTORS.has(a.categoryId));
  if (topDistractor) {
    const hasLimit = limits.some(
      (l) =>
        l.enabled &&
        ((l.kind === "app" && l.target === topDistractor.appKey) ||
          (l.kind === "category" && l.target === topDistractor.categoryId)),
    );
    out.push({
      id: "top-distractor",
      title: topDistractor.displayName,
      body: hasLimit
        ? `${formatDuration(topDistractor.durationMs)} today — your limit is already on.`
        : `${formatDuration(topDistractor.durationMs)} today. A soft limit usually helps.`,
      metricLabel: "Top distractor",
      metricValue: formatDuration(topDistractor.durationMs),
      action: hasLimit ? "limits" : "limits",
      actionLabel: hasLimit ? "Review limits" : "Set a limit",
      tone: "warn",
    });
  }

  const deep = summary.byCategory.find((c) => c.categoryId === "deep_work")?.durationMs ?? 0;
  const deepShare = deep / summary.totalMs;
  out.push({
    id: "deep-work",
    title: "Focus share",
    body:
      deepShare >= 0.45
        ? "Strong deep-work share — protect another block while it’s working."
        : "Deep work is a smaller slice — one 50m focus block helps.",
    metricLabel: "Deep work",
    metricValue: `${Math.round(deepShare * 100)}%`,
    action: "focus",
    actionLabel: "Start focus",
    tone: deepShare >= 0.45 ? "ok" : "soft",
  });

  const hot = limits
    .filter((l) => l.enabled && l.mode !== "off")
    .map((l) => {
      const used =
        l.kind === "category"
          ? (summary.byCategory.find((c) => c.categoryId === l.target)?.durationMs ?? 0)
          : (summary.byApp.find((a) => a.appKey === l.target)?.durationMs ?? 0);
      return { l, progress: used / Math.max(1, l.softDailyMins * 60_000) };
    })
    .sort((a, b) => b.progress - a.progress)[0];

  if (hot && hot.progress >= 0.7) {
    out.push({
      id: "limit-hot",
      title: hot.l.label,
      body:
        hot.progress >= 1
          ? "Past your soft daily — take a reset or switch to focus."
          : `At ${Math.round(hot.progress * 100)}% of your soft daily.`,
      metricLabel: "Limit",
      metricValue: `${Math.round(Math.min(hot.progress, 1.5) * 100)}%`,
      action: "limits",
      actionLabel: "Open limits",
      tone: hot.progress >= 1 ? "warn" : "soft",
    });
  }

  return out.slice(0, 3);
}

export function afterHoursMs(summary: TodaySummary | null, workEnd = "17:00"): number {
  if (!summary) return 0;
  // Desktop proxy: entertainment + late browser share when evening
  const hour = new Date().getHours();
  const endH = Number((workEnd ?? "17:00").split(":")[0] ?? 17);
  if (hour < endH) return 0;
  return (
    (summary.byCategory.find((c) => c.categoryId === "entertainment")?.durationMs ?? 0) +
    Math.round((summary.byCategory.find((c) => c.categoryId === "browser")?.durationMs ?? 0) * 0.35)
  );
}

export function energySignal(summary: TodaySummary | null): {
  label: string;
  body: string;
  level: "calm" | "busy" | "restless";
} {
  if (!summary || summary.totalMs < 10 * 60_000) {
    return {
      label: "Warming up",
      body: "Not enough signal yet to read energy on this desk.",
      level: "calm",
    };
  }
  const apps = summary.byApp.length;
  const mins = summary.totalMs / 60_000;
  const hopsPerHour = apps / Math.max(mins / 60, 0.25);
  if (hopsPerHour > 8) {
    return {
      label: "Restless",
      body: "Lots of app hopping relative to time tracked — a focus boundary usually helps.",
      level: "restless",
    };
  }
  if (hopsPerHour > 4) {
    return {
      label: "Busy",
      body: "Attention is spreading across several apps. Protect one stretch next.",
      level: "busy",
    };
  }
  return {
    label: "Steady",
    body: "App switching looks calm relative to tracked time.",
    level: "calm",
  };
}

export type WeeklyReport = {
  headline: string;
  bullets: string[];
  totalMins: number;
  deepShare: number;
  bestDay: string | null;
  commitment: string;
};

export function buildWeeklyReport(
  week: WeekDay[],
  focusCompletedMins: number,
): WeeklyReport {
  const totalMs = week.reduce((n, d) => n + d.totalMs, 0);
  const deepMs = week.reduce((n, d) => n + d.deepMs, 0);
  const best = [...week].sort((a, b) => b.deepMs - a.deepMs)[0];
  const deepShare = totalMs > 0 ? deepMs / totalMs : 0;
  const totalMins = Math.round(totalMs / 60_000);
  return {
    headline:
      totalMins === 0
        ? "This week is still quiet on this desk"
        : deepShare >= 0.4
          ? "Deep work held this week"
          : "Protect deeper stretches next week",
    bullets: [
      `${totalMins}m tracked across the last 7 days`,
      `~${Math.round(deepShare * 100)}% deep work share`,
      focusCompletedMins > 0
        ? `${focusCompletedMins}m in completed focus blocks`
        : "No completed focus blocks logged yet",
      best && best.totalMs > 0
        ? `Strongest deep day: ${best.weekday} (${formatDuration(best.deepMs)})`
        : "Keep using the PC — the week chart will fill in",
    ],
    totalMins,
    deepShare,
    bestDay: best?.weekday ?? null,
    commitment:
      deepShare >= 0.4
        ? "Keep one 50m maker block on your two busiest days."
        : "Set one soft browser limit and finish three focus blocks.",
  };
}
