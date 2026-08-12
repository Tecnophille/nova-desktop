import { supabase } from "./supabase";

/** Read Pro entitlement from mirrored subscriptions table (RevenueCat webhook). */
export async function fetchIsPro(userId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase
    .from("subscriptions")
    .select("entitlement, status, renews_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return false;
  const active =
    data.status === "active" ||
    data.status === "trial" ||
    data.status === "grace" ||
    data.entitlement === "pro";
  if (!active) return false;
  if (data.renews_at && new Date(data.renews_at).getTime() < Date.now() && data.status === "expired") {
    return false;
  }
  return Boolean(active);
}
