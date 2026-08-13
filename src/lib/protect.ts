import { APP_PRESETS, CATEGORY_PRESETS } from "./limits";
import type { TodaySummary } from "./native";
import type { AppLimit } from "./storage";

export type LimitKey = {
  kind: "app" | "category";
  target: string;
  label: string;
  softDailyMins: number;
};

const DISTRACTOR_WORDS = [
  "youtube",
  "netflix",
  "twitch",
  "reddit",
  "tiktok",
  "instagram",
  "facebook",
  "twitter",
  "x.com",
  "game",
  "steam",
  "discord",
  "spotify",
];

/** Map a foreground label or recap pull into a limit we can actually set. */
export function inferLimitFromLabel(raw: string): LimitKey {
  const s = (raw || "").toLowerCase();

  for (const p of APP_PRESETS) {
    if (s.includes(p.target) || s.includes(p.label.toLowerCase())) {
      return { kind: "app", target: p.target, label: p.label, softDailyMins: p.softDailyMins };
    }
  }

  if (s.includes("firefox") || s.includes("brave") || s.includes("opera") || s.includes("safari") || s.includes("browser")) {
    const cat = CATEGORY_PRESETS.find((c) => c.target === "browser")!;
    return { kind: "category", ...cat };
  }
  if (s.includes("slack") || s.includes("teams") || s.includes("zoom") || s.includes("meet") || s.includes("chat")) {
    const cat = CATEGORY_PRESETS.find((c) => c.target === "communication")!;
    return { kind: "category", ...cat };
  }
  if (s.includes("entertainment") || DISTRACTOR_WORDS.some((w) => s.includes(w))) {
    const cat = CATEGORY_PRESETS.find((c) => c.target === "entertainment")!;
    return { kind: "category", ...cat };
  }

  const slug = s.replace(/[^a-z0-9]+/g, "").slice(0, 24) || "app";
  const label = raw.trim().slice(0, 40) || "This app";
  return { kind: "app", target: slug, label, softDailyMins: 45 };
}

export function isLikelyDistractor(label: string | null | undefined): boolean {
  if (!label) return false;
  const s = label.toLowerCase();
  return (
    APP_PRESETS.some((p) => s.includes(p.target) || s.includes(p.label.toLowerCase())) ||
    DISTRACTOR_WORDS.some((w) => s.includes(w)) ||
    s.includes("chrome") ||
    s.includes("edge") ||
    s.includes("firefox") ||
    s.includes("browser")
  );
}

export function recapPullIsDistracting(pull: string): boolean {
  return pull === "Browser" || pull === "Chat / meetings" || pull === "Entertainment";
}

/** Top apps today that don’t already have a limit — for Limits “suggested”. */
export function suggestTodayLimits(summary: TodaySummary | null, limits: AppLimit[]): LimitKey[] {
  if (!summary) return [];
  const taken = new Set(
    limits.filter((l) => l.enabled).map((l) => `${l.kind}:${l.target.toLowerCase()}`),
  );
  const out: LimitKey[] = [];
  for (const row of summary.byApp) {
    if (row.durationMs < 8 * 60_000) continue;
    const key = inferLimitFromLabel(row.displayName || row.appKey);
    const sig = `${key.kind}:${key.target.toLowerCase()}`;
    if (taken.has(sig) || out.some((o) => `${o.kind}:${o.target}` === sig)) continue;
    out.push(key);
    if (out.length >= 3) break;
  }
  return out;
}
