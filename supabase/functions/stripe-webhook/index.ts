import { corsHeaders, json } from "../_shared/cors.ts";
import {
  periodEndIso,
  serviceClient,
  stripeForm,
  upsertProFromStripe,
} from "../_shared/stripe.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  if (!secret || !stripeKey) return json({ error: "Webhook not configured" }, 501);

  const raw = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";
  try {
    await verifyStripeSignature(raw, sig, secret);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Bad signature" }, 400);
  }

  const event = JSON.parse(raw) as {
    type?: string;
    data?: { object?: Record<string, unknown> };
  };
  const obj = event.data?.object ?? {};
  const admin = serviceClient();

  try {
    if (event.type === "checkout.session.completed") {
      const userId = userIdFrom(obj);
      if (!userId) return json({ received: true, skipped: "no user" });
      const subId = typeof obj.subscription === "string" ? obj.subscription : null;
      let stripeStatus = "active";
      let renewsAt: string | null = null;
      if (subId) {
        const sub = await stripeForm(stripeKey, "GET", `subscriptions/${subId}`);
        stripeStatus = String(sub.status ?? "active");
        renewsAt = periodEndIso(sub.current_period_end);
      }
      await upsertProFromStripe({
        admin,
        userId,
        customerId: typeof obj.customer === "string" ? obj.customer : null,
        subscriptionId: subId,
        stripeStatus,
        renewsAt,
      });
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const userId = await userIdForSubscription(admin, stripeKey, obj);
      if (!userId) return json({ received: true, skipped: "no user" });
      await upsertProFromStripe({
        admin,
        userId,
        customerId: typeof obj.customer === "string" ? obj.customer : null,
        subscriptionId: typeof obj.id === "string" ? obj.id : null,
        stripeStatus: event.type === "customer.subscription.deleted" ? "canceled" : String(obj.status ?? ""),
        renewsAt: periodEndIso(obj.current_period_end),
      });
    }
    return json({ received: true });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Webhook failed" }, 500);
  }
});

function userIdFrom(obj: Record<string, unknown>): string | null {
  const meta = (obj.metadata ?? {}) as Record<string, string>;
  if (meta.user_id) return meta.user_id;
  if (typeof obj.client_reference_id === "string") return obj.client_reference_id;
  return null;
}

async function userIdForSubscription(
  admin: ReturnType<typeof serviceClient>,
  stripeKey: string,
  obj: Record<string, unknown>,
): Promise<string | null> {
  const fromMeta = userIdFrom(obj);
  if (fromMeta) return fromMeta;
  const customerId = typeof obj.customer === "string" ? obj.customer : null;
  if (customerId) {
    const row = await admin
      .from("billing_customers")
      .select("user_id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    if (row.data?.user_id) return row.data.user_id as string;
    const customer = await stripeForm(stripeKey, "GET", `customers/${customerId}`);
    const meta = (customer.metadata ?? {}) as Record<string, string>;
    if (meta.user_id) return meta.user_id;
  }
  return null;
}

async function verifyStripeSignature(payload: string, header: string, secret: string) {
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const [k, ...rest] = p.split("=");
      return [k.trim(), rest.join("=")];
    }),
  );
  const timestamp = parts.t;
  const expected = parts.v1;
  if (!timestamp || !expected) throw new Error("Missing Stripe signature");
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) throw new Error("Stripe signature expired");

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== expected) throw new Error("Stripe signature mismatch");
}
