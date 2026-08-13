import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.50.0";

export async function stripeForm(
  secret: string,
  method: "GET" | "POST",
  path: string,
  params?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: method === "POST" && params ? new URLSearchParams(params) : undefined,
  });
  const json = (await res.json()) as Record<string, unknown> & {
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message ?? `Stripe ${path} failed`);
  }
  return json;
}

export function mapStripeStatus(status: string | undefined): {
  entitlement: string;
  status: string;
} {
  if (status === "trialing") return { entitlement: "pro", status: "trial" };
  if (status === "active") return { entitlement: "pro", status: "active" };
  if (status === "past_due" || status === "unpaid") return { entitlement: "pro", status: "grace" };
  return { entitlement: "free", status: "expired" };
}

export function periodEndIso(seconds: unknown): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

export async function upsertProFromStripe(opts: {
  admin: SupabaseClient;
  userId: string;
  customerId?: string | null;
  subscriptionId?: string | null;
  stripeStatus?: string;
  renewsAt?: string | null;
}): Promise<void> {
  const mapped = mapStripeStatus(opts.stripeStatus);
  if (opts.customerId) {
    await opts.admin.from("billing_customers").upsert({
      user_id: opts.userId,
      stripe_customer_id: opts.customerId,
      updated_at: new Date().toISOString(),
    });
  }

  const now = new Date().toISOString();
  const full: Record<string, unknown> = {
    entitlement: mapped.entitlement,
    status: mapped.status,
    renews_at: opts.renewsAt,
    provider: "stripe",
    updated_at: now,
  };
  if (opts.subscriptionId) full.stripe_subscription_id = opts.subscriptionId;
  const slim = {
    entitlement: mapped.entitlement,
    status: mapped.status,
    renews_at: opts.renewsAt,
    updated_at: now,
  };

  const existing = await opts.admin
    .from("subscriptions")
    .select("user_id")
    .eq("user_id", opts.userId)
    .maybeSingle();

  if (existing.data) {
    const updated = await opts.admin.from("subscriptions").update(full).eq("user_id", opts.userId);
    if (updated.error) {
      const retry = await opts.admin.from("subscriptions").update(slim).eq("user_id", opts.userId);
      if (retry.error) throw new Error(retry.error.message);
    }
    return;
  }

  const inserted = await opts.admin.from("subscriptions").insert({
    user_id: opts.userId,
    rc_app_user_id: opts.userId,
    ...full,
  });
  if (inserted.error) {
    const retry = await opts.admin.from("subscriptions").insert({
      user_id: opts.userId,
      rc_app_user_id: opts.userId,
      ...slim,
    });
    if (retry.error) throw new Error(retry.error.message);
  }
}

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return createClient(url, key, { auth: { persistSession: false } });
}
