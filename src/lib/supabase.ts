import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL ?? "";
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

export const supabaseUrl = url;
export const supabaseAnonKey = anon;

export const isSupabaseConfigured =
  Boolean(url) &&
  Boolean(anon) &&
  !url.includes("your-project") &&
  !anon.includes("your-anon");

/** Category sync is on when opted-in locally; env flag only forces-off for ops. */
export const desktopSyncEnvAllowed = import.meta.env.VITE_DESKTOP_SYNC_ENABLED !== "0";

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, anon, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    })
  : null;

export type { Session, User };

export type Profile = {
  id: string;
  full_name: string | null;
  ai_personality: string | null;
  onboarding_completed: boolean | null;
  occupation?: string | null;
};

export async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, ai_personality, onboarding_completed")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.warn("profile fetch failed", error.message);
    return null;
  }
  return data;
}
