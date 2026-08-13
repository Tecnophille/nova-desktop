import { supabase } from "./supabase";

export type SubscriptionInfo = {
  isPro: boolean;
  status: string | null;
  renewsAt: string | null;
  provider: string | null;
};

/** Read Pro entitlement from mirrored subscriptions (RevenueCat or Stripe). */
export async function fetchSubscription(userId: string): Promise<SubscriptionInfo> {
  const empty: SubscriptionInfo = { isPro: false, status: null, renewsAt: null, provider: null };
  if (!supabase) return empty;
  const { data, error } = await supabase
    .from("subscriptions")
    .select("entitlement, status, renews_at, provider")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    if (error && /provider/i.test(error.message)) {
      return fetchSubscriptionLegacy(userId);
    }
    return empty;
  }

  return {
    isPro: isActivePro(data.entitlement, data.status, data.renews_at),
    status: data.status ?? null,
    renewsAt: data.renews_at ?? null,
    provider: data.provider ?? null,
  };
}

async function fetchSubscriptionLegacy(userId: string): Promise<SubscriptionInfo> {
  const empty: SubscriptionInfo = { isPro: false, status: null, renewsAt: null, provider: null };
  if (!supabase) return empty;
  const { data, error } = await supabase
    .from("subscriptions")
    .select("entitlement, status, renews_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return empty;
  return {
    isPro: isActivePro(data.entitlement, data.status, data.renews_at),
    status: data.status ?? null,
    renewsAt: data.renews_at ?? null,
    provider: null,
  };
}

function isActivePro(entitlement: string | null, status: string | null, renewsAt: string | null): boolean {
  const active =
    status === "active" ||
    status === "trial" ||
    status === "grace" ||
    entitlement === "pro";
  if (!active) return false;
  if (renewsAt && new Date(renewsAt).getTime() < Date.now() && status === "expired") return false;
  return true;
}

export async function fetchIsPro(userId: string): Promise<boolean> {
  return (await fetchSubscription(userId)).isPro;
}
