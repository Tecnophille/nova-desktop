import { getCategoryBreakdownForSync, getDeviceId, getPrivacySettings } from "./native";
import { desktopSyncEnvAllowed, supabase } from "./supabase";
import { fetchIsPro } from "./subscription";

export async function cloudSyncAllowed(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: "Supabase isn’t configured." };
  if (!desktopSyncEnvAllowed) {
    return { ok: false, message: "Cloud sync is disabled for this build." };
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return { ok: false, message: "Sign in first." };
  const pro = await fetchIsPro(session.user.id);
  if (!pro) {
    return { ok: false, message: "Linking devices is Pro. This PC stays local on Free." };
  }
  const privacy = await getPrivacySettings();
  if (!privacy.categorySync) {
    return { ok: false, message: "Turn on device link in Devices first." };
  }
  return { ok: true };
}

export async function registerDesktopDevice(appVersion = "0.1.0"): Promise<void> {
  if (!supabase) return;
  const allowed = await cloudSyncAllowed();
  if (!allowed.ok) return;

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
    console.warn("device registration failed", error.message);
  }
}

export async function syncCategoryAggregates(): Promise<{ ok: boolean; message: string }> {
  const gate = await cloudSyncAllowed();
  if (!gate.ok) return gate;
  if (!supabase) return { ok: false, message: "Supabase isn’t configured." };

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return { ok: false, message: "Sign in to sync." };

  await registerDesktopDevice();

  const payload = await getCategoryBreakdownForSync();
  if (payload.totalMs <= 0) {
    return { ok: true, message: "This PC is linked. No usage to sync yet today." };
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
    return { ok: false, message: error.message };
  }
  return { ok: true, message: "This PC’s day is on your Nova account." };
}

/** Background sync only when Pro + user opted into device link. */
export async function maybeAutoSync(): Promise<void> {
  try {
    const gate = await cloudSyncAllowed();
    if (!gate.ok) return;
    await syncCategoryAggregates();
  } catch {
    /* quiet — desktop stays local */
  }
}
