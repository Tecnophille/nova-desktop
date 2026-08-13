# Desktop Pro billing (Stripe)

Same Nova account as mobile. Desktop Checkout writes the existing `subscriptions` row so `fetchIsPro` keeps working.

## 1. Schema

Apply `docs/migrations/011_desktop_companion.sql` then `docs/migrations/012_desktop_billing.sql` (both applied to Novaai).

## 2. Secrets (Supabase Edge)

```bash
supabase secrets set STRIPE_SECRET_KEY=sk_live_...
supabase secrets set STRIPE_PRICE_PRO=price_...
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
```

Optional:

```bash
supabase secrets set STRIPE_SUCCESS_URL="https://nova-ai.app/?desktop_billing=success&session_id={CHECKOUT_SESSION_ID}"
supabase secrets set STRIPE_CANCEL_URL="https://nova-ai.app/?desktop_billing=cancel"
supabase secrets set STRIPE_PORTAL_RETURN_URL="https://nova-ai.app/?desktop_billing=portal"
```

## 3. Deploy functions

From this repo (linked to the Nova mobile project):

```bash
supabase functions deploy desktop-billing
supabase functions deploy stripe-webhook --no-verify-jwt
```

Stripe Dashboard → Webhooks → add  
`https://<project>.supabase.co/functions/v1/stripe-webhook`  
events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.

## 4. Client

No Stripe publishable key in the desktop app. Paywall calls `desktop-billing` with the user JWT, opens Checkout in the system browser, then polls / syncs until Pro unlocks.

Optional `.env`: `VITE_PRO_PRICE_LABEL=$8 / month` (display only).
