import { supabase } from "./supabase";

export type OnboardingDraft = {
  fullName: string;
  occupation: string;
  workStartTime: string;
  workEndTime: string;
  sleepStartTime: string;
  sleepEndTime: string;
};

export async function completeDesktopOnboarding(
  userId: string,
  draft: OnboardingDraft,
): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: draft.fullName.trim(),
      occupation: draft.occupation.trim() || "Knowledge worker",
      work_start_time: draft.workStartTime,
      work_end_time: draft.workEndTime,
      sleep_start_time: draft.sleepStartTime,
      sleep_end_time: draft.sleepEndTime,
      preferred_wake_time: draft.sleepEndTime,
      goals: ["Protect deep work time", "Improve focus and energy"],
      ai_personality: "calm",
      productivity_style: "hybrid",
      permissions: {
        calendar: false,
        notifications: true,
        location: false,
        microphone: false,
        usage: true,
      },
      timezone,
      onboarding_completed: true,
    })
    .eq("id", userId);

  if (profileError) throw new Error(profileError.message);

  const { error: settingsError } = await supabase.from("user_settings").upsert(
    {
      user_id: userId,
      reminder_style: "balanced",
      notifications_enabled: true,
    },
    { onConflict: "user_id" },
  );

  if (settingsError) throw new Error(settingsError.message);
}
