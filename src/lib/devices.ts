import { formatDuration, getDeviceId, type TodaySummary, type WeekDay } from "./native";
import { supabase } from "./supabase";

export type CloudDaySummary = {
  dateKey: string;
  source: string;
  totalMs: number;
  focusMs: number;
  distractorMs: number;
  categoryBreakdown: Record<string, number>;
  syncedAt: string | null;
};

export type LinkedDevice = {
  key: string;
  label: string;
  platform: string;
  source: string;
  lastSeenAt: string | null;
  todayMs: number;
  todayFocusMs: number;
  thisPc: boolean;
};

export function sourceLabel(source: string): string {
  const s = (source || "").toLowerCase();
  if (s === "windows") return "Windows PC";
  if (s === "macos") return "Mac";
  if (s === "ios") return "iPhone";
  if (s === "android") return "Android";
  if (s === "web") return "Web";
  return source || "Device";
}

export function platformToSource(platform: string): string {
  const p = platform.toLowerCase();
  if (p === "ios") return "ios";
  if (p === "android") return "android";
  if (p === "macos") return "macos";
  if (p === "windows") return "windows";
  if (p === "web") return "web";
  return p || "other";
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function fetchCloudSummaries(userId: string): Promise<CloudDaySummary[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("attention_day_summaries")
    .select("date_key, source, total_ms, focus_ms, distractor_ms, category_breakdown, synced_at")
    .eq("user_id", userId)
    .order("date_key", { ascending: false })
    .limit(90);
  if (error || !data) return [];
  return data.map((row) => ({
    dateKey: String(row.date_key).slice(0, 10),
    source: (row.source as string | null) || "android",
    totalMs: Number(row.total_ms) || 0,
    focusMs: Number(row.focus_ms) || 0,
    distractorMs: Number(row.distractor_ms) || 0,
    categoryBreakdown: (row.category_breakdown as Record<string, number>) ?? {},
    syncedAt: (row.synced_at as string | null) ?? null,
  }));
}

export async function fetchLinkedDevices(
  userId: string,
  local: TodaySummary | null,
  cloud = true,
): Promise<LinkedDevice[]> {
  const localPc: LinkedDevice = {
    key: "windows-local",
    label: "This PC",
    platform: "windows",
    source: "windows",
    lastSeenAt: null,
    todayMs: local?.totalMs ?? 0,
    todayFocusMs: local?.byCategory.find((c) => c.categoryId === "deep_work")?.durationMs ?? 0,
    thisPc: true,
  };
  if (!cloud || !supabase) return [localPc];

  const localId = await getDeviceId().catch(() => null);
  const summaries = await fetchCloudSummaries(userId);
  const today = todayKey();

  const devices = supabase
    ? (
        await supabase
          .from("devices")
          .select("id, device_id, platform, last_seen_at, app_version")
          .eq("user_id", userId)
          .order("last_seen_at", { ascending: false })
      ).data ?? []
    : [];

  const byKey = new Map<string, LinkedDevice>();

  for (const d of devices) {
    const source = platformToSource(String(d.platform ?? ""));
    const thisPc = Boolean(localId && d.device_id === localId);
    const todayRow = summaries.find((s) => s.source === source && s.dateKey === today);
    byKey.set(source, {
      key: source,
      label: thisPc ? "This PC" : sourceLabel(source),
      platform: String(d.platform ?? source),
      source,
      lastSeenAt: (d.last_seen_at as string | null) ?? null,
      todayMs: todayRow?.totalMs ?? (thisPc ? (local?.totalMs ?? 0) : 0),
      todayFocusMs: todayRow?.focusMs ?? 0,
      thisPc,
    });
  }

  for (const s of summaries) {
    if (byKey.has(s.source)) continue;
    const todayRow = summaries.find((row) => row.source === s.source && row.dateKey === today);
    byKey.set(s.source, {
      key: s.source,
      label: s.source === "windows" ? "Windows PC" : sourceLabel(s.source),
      platform: s.source,
      source: s.source,
      lastSeenAt: todayRow?.syncedAt ?? s.syncedAt,
      todayMs: todayRow?.totalMs ?? 0,
      todayFocusMs: todayRow?.focusMs ?? 0,
      thisPc: false,
    });
  }

  if (![...byKey.values()].some((d) => d.thisPc)) {
    byKey.set(localPc.key, localPc);
  }

  return [...byKey.values()].sort((a, b) => Number(b.thisPc) - Number(a.thisPc));
}

export function weekFromSummaries(rows: CloudDaySummary[], source: string): WeekDay[] {
  const today = new Date();
  const out: WeekDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const hit = rows.find((r) => r.source === source && r.dateKey === dateKey);
    out.push({
      dateKey,
      weekday: d.toLocaleDateString(undefined, { weekday: "short" }),
      totalMs: hit?.totalMs ?? 0,
      deepMs: hit?.focusMs ?? 0,
    });
  }
  return out;
}

export function formatSeen(iso: string | null): string {
  if (!iso) return "Not linked yet";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "Unknown";
  const mins = Math.round((Date.now() - t) / 60_000);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / (60 * 24))}d ago`;
}

export { formatDuration };
