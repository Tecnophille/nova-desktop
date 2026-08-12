import { desktopSyncEnvAllowed, supabase } from "./supabase";
import { getCategoryBreakdownForSync, getDeviceId, getPrivacySettings } from "./native";

export async function registerDesktopDevice(appVersion = "0.1.0"): Promise<void> {
  if (!supabase) return;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return;

  const deviceId = await getDeviceId();
  const { error } = await supabase.from("devices").upsert(
    {
      user_id: session.user.id,
      device_id: deviceId,
      platform: "windows",
      app_version: appVersion,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "user_id,device_id" },
  );
  if (error) {
    console.warn("device registration failed (apply 011_desktop_companion.sql?)", error.message);
  }
}

export async function syncCategoryAggregates(): Promise<{ ok: boolean; message: string }> {
  if (!supabase) {
    return { ok: false, message: "Supabase is not configured." };
  }
  if (!desktopSyncEnvAllowed) {
    return { ok: false, message: "Cloud sync disabled by VITE_DESKTOP_SYNC_ENABLED=0." };
  }

  const privacy = await getPrivacySettings();
  if (!privacy.categorySync) {
    return { ok: false, message: "Turn on category sync in Privacy first." };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    return { ok: false, message: "Sign in to sync." };
  }

  const payload = await getCategoryBreakdownForSync();
  if (payload.totalMs <= 0) {
    return { ok: false, message: "No desktop usage yet today." };
  }

  const { error } = await supabase.from("attention_day_summaries").upsert(
    {
      user_id: session.user.id,
      date_key: payload.dateKey,
      total_ms: Math.round(payload.totalMs),
      focus_ms: Math.round(payload.focusMs),
      distractor_ms: Math.round(payload.distractorMs),
      after_hours_ms: Math.round(payload.afterHoursMs),
      category_breakdown: payload.categoryBreakdown,
      source: "windows",
      synced_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date_key,source" },
  );

  if (error) {
    return {
      ok: false,
      message: `${error.message} — apply docs/migrations/011_desktop_companion.sql if needed.`,
    };
  }
  return { ok: true, message: "Category aggregates synced to Nova cloud." };
}

/** Background sync when opted in — call from shell interval. */
export async function maybeAutoSync(): Promise<void> {
  try {
    const privacy = await getPrivacySettings();
    if (!privacy.categorySync) return;
    await syncCategoryAggregates();
  } catch {
    /* quiet */
  }
}
