import { isLikelyDistractor } from "./protect";
import type { TodaySummary } from "./native";
import type { AppLimit } from "./storage";

export type TimeSinkState = "now" | "running" | "earlier";

export type TimeSink = {
  appKey: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  durationMs: number;
  share: number;
  state: TimeSinkState;
  hasLimit: boolean;
  distractor: boolean;
};

const SKIP = new Set(["nova", "system"]);

const CATEGORY_LABEL: Record<string, string> = {
  browser: "Browser",
  entertainment: "Entertainment",
  communication: "Chat",
  deep_work: "Deep work",
  system: "System",
  other: "Other",
  nova: "Nova",
};

export function categoryLabel(id: string): string {
  return CATEGORY_LABEL[id] ?? id.replace(/_/g, " ");
}

function matchesCurrent(row: { appKey: string; displayName: string }, current: string | null): boolean {
  if (!current) return false;
  const cur = current.toLowerCase();
  const key = row.appKey.toLowerCase();
  const name = row.displayName.toLowerCase();
  return (
    key === cur ||
    name === cur ||
    cur.includes(key) ||
    name.includes(cur) ||
    cur.includes(name)
  );
}

function stillRunning(
  row: { appKey: string; displayName: string },
  running: string[],
): boolean {
  const key = row.appKey.toLowerCase();
  const name = row.displayName.toLowerCase().replace(/\s+/g, "");
  return running.some((r) => {
    const p = r.toLowerCase();
    return p === key || key.includes(p) || p.includes(key) || name.includes(p) || p.includes(name);
  });
}

function hasLimitFor(
  row: { appKey: string; displayName: string; categoryId: string },
  limits: AppLimit[],
): boolean {
  return limits.some((l) => {
    if (!l.enabled || l.mode === "off") return false;
    if (l.kind === "category") return l.target === row.categoryId;
    const t = l.target.toLowerCase();
    const lab = l.label.toLowerCase();
    return (
      row.appKey.toLowerCase() === t ||
      row.displayName.toLowerCase() === lab ||
      row.appKey.toLowerCase().includes(t) ||
      row.displayName.toLowerCase().includes(lab)
    );
  });
}

/** Apps that actually ate attention today — including ones still running in the background. */
export function buildTimeSinks(summary: TodaySummary | null, limits: AppLimit[]): TimeSink[] {
  if (!summary) return [];
  const running = (summary.runningApps ?? []).map((n) => n.toLowerCase());
  const rows = summary.byApp.filter((a) => !SKIP.has(a.categoryId) && a.durationMs >= 30_000);
  const max = Math.max(1, ...rows.map((a) => a.durationMs), summary.totalMs);
  const out: TimeSink[] = rows.slice(0, 8).map((row) => {
    const now = matchesCurrent(row, summary.currentApp);
    const alive = stillRunning(row, running);
    return {
      appKey: row.appKey,
      displayName: row.displayName,
      categoryId: row.categoryId,
      categoryLabel: categoryLabel(row.categoryId),
      durationMs: row.durationMs,
      share: row.durationMs / max,
      state: now ? "now" : alive ? "running" : "earlier",
      hasLimit: hasLimitFor(row, limits),
      distractor: isLikelyDistractor(row.displayName) || row.categoryId === "browser" || row.categoryId === "entertainment",
    };
  });

  if (
    summary.currentApp &&
    !out.some((s) => matchesCurrent(s, summary.currentApp))
  ) {
    out.unshift({
      appKey: summary.currentApp.toLowerCase(),
      displayName: summary.currentApp,
      categoryId: "other",
      categoryLabel: "Now",
      durationMs: 0,
      share: 0.08,
      state: "now",
      hasLimit: hasLimitFor(
        { appKey: summary.currentApp.toLowerCase(), displayName: summary.currentApp, categoryId: "other" },
        limits,
      ),
      distractor: isLikelyDistractor(summary.currentApp),
    });
  }

  return out.slice(0, 8);
}

export function sinkStateLabel(state: TimeSinkState): string {
  if (state === "now") return "in front";
  if (state === "running") return "still running";
  return "earlier";
}
