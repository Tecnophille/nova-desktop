import { invoke } from "@tauri-apps/api/core";

export type TodaySummary = {
  dateKey: string;
  totalMs: number;
  byApp: Array<{
    appKey: string;
    displayName: string;
    categoryId: string;
    durationMs: number;
  }>;
  byCategory: Array<{
    categoryId: string;
    durationMs: number;
  }>;
  currentApp: string | null;
  runningApps?: string[];
};

export type WeekDay = {
  dateKey: string;
  weekday: string;
  totalMs: number;
  deepMs: number;
};

export type PrivacySettings = {
  captureTitles: boolean;
  categorySync: boolean;
  startOnLogin: boolean;
};

export type SyncPayload = {
  dateKey: string;
  totalMs: number;
  focusMs: number;
  distractorMs: number;
  afterHoursMs: number;
  categoryBreakdown: Record<string, number>;
  source: string;
};

export async function getTodaySummary(): Promise<TodaySummary> {
  return invoke("get_today_summary");
}

export async function getWeekTrend(): Promise<WeekDay[]> {
  return invoke("get_week_trend");
}

export async function getPrivacySettings(): Promise<PrivacySettings> {
  return invoke("get_privacy_settings");
}

export async function setPrivacySetting(
  key: "capture_titles" | "category_sync" | "start_on_login",
  value: boolean,
): Promise<PrivacySettings> {
  return invoke("set_privacy_setting", { key, value });
}

export async function getDeviceId(): Promise<string> {
  return invoke("get_device_id");
}

export async function getCategoryBreakdownForSync(): Promise<SyncPayload> {
  return invoke("get_category_breakdown_for_sync");
}

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
