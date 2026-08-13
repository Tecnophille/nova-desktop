import { createClient } from "https://esm.sh/@supabase/supabase-js@2.50.0";
import { corsHeaders, json } from "../_shared/cors.ts";
import {
  periodEndIso,
  serviceClient,
  stripeForm,
  upsertProFromStripe,
} from "../_shared/stripe.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const secret = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
    const priceId = Deno.env.get("STRIPE_PRICE_PRO") ?? "";
    if (!secret || !priceId) {
      return json(
        { error: "Desktop billing isn’t configured. Set STRIPE_SECRET_KEY and STRIPE_PRICE_PRO." },
        501,
      );
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Sign in to buy Pro" }, 401);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();
    if (userErr || !user) return json({ error: "Sign in to buy Pro" }, 401);

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      sessionId?: string;
    };
    const action = body.action ?? "checkout";
    const admin = serviceClient();

    const customerId = await ensureCustomer(admin, secret, user.id, user.email);

    if (action === "portal") {
      const success =
        Deno.env.get("STRIPE_PORTAL_RETURN_URL") ?? "https://nova-ai.app/?desktop_billing=portal";
      const session = await stripeForm(secret, "POST", "billing_portal/sessions", {
        customer: customerId,
        return_url: success,
      });
      return json({ url: session.url });
    }

    if (action === "sync") {
      const sessionId = body.sessionId;
      if (!sessionId) return json({ error: "Missing checkout session" }, 400);
      const session = await stripeForm(secret, "GET", `checkout/sessions/${sessionId}`);
      const meta = (session.metadata ?? {}) as Record<string, string>;
      const sessionUser = meta.user_id || (session.client_reference_id as string | undefined);
      if (sessionUser && sessionUser !== user.id) {
        return json({ error: "Checkout belongs to another account" }, 403);
      }
      const paid =
        session.payment_status === "paid" ||
        session.status === "complete" ||
        Boolean(session.subscription);
      if (!paid) return json({ isPro: false });

      let stripeStatus = "active";
      let renewsAt: string | null = null;
      const subId =
        typeof session.subscription === "string"
          ? session.subscription
          : ((session.subscription as { id?: string } | null)?.id ?? null);
      if (subId) {
        const sub = await stripeForm(secret, "GET", `subscriptions/${subId}`);
        stripeStatus = String(sub.status ?? "active");
        renewsAt = periodEndIso(sub.current_period_end);
      }

      await upsertProFromStripe({
        admin,
        userId: user.id,
        customerId: typeof session.customer === "string" ? session.customer : customerId,
        subscriptionId: subId,
        stripeStatus,
        renewsAt,
      });
      return json({ isPro: stripeStatus === "active" || stripeStatus === "trialing" || stripeStatus === "past_due" });
    }

    const successUrl =
      Deno.env.get("STRIPE_SUCCESS_URL") ??
      "https://nova-ai.app/?desktop_billing=success&session_id={CHECKOUT_SESSION_ID}";
    const cancelUrl =
      Deno.env.get("STRIPE_CANCEL_URL") ?? "https://nova-ai.app/?desktop_billing=cancel";

    const session = await stripeForm(secret, "POST", "checkout/sessions", {
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: "true",
      "metadata[user_id]": user.id,
      "metadata[source]": "desktop",
      "subscription_data[metadata][user_id]": user.id,
      "subscription_data[metadata][source]": "desktop",
    });

    return json({ url: session.url, sessionId: session.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Billing failed";
    return json({ error: message }, 500);
  }
});

async function ensureCustomer(
  admin: ReturnType<typeof serviceClient>,
  secret: string,
  userId: string,
  email: string | undefined,
): Promise<string> {
  const existing = await admin
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing.data?.stripe_customer_id) return existing.data.stripe_customer_id as string;

  const params: Record<string, string> = {
    "metadata[user_id]": userId,
    "metadata[source]": "desktop",
  };
  if (email) params.email = email;
  const customer = await stripeForm(secret, "POST", "customers", params);
  const id = String(customer.id);
  await admin.from("billing_customers").upsert({
    user_id: userId,
    stripe_customer_id: id,
    updated_at: new Date().toISOString(),
  });
  return id;
}
