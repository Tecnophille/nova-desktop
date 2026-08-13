import { supabase } from "./supabase";

const PENDING_KEY = "nova.desktop.billing.pending.v1";

export type PendingCheckout = {
  sessionId: string;
  startedAt: number;
};

type BillingResponse = {
  url?: string;
  sessionId?: string;
  isPro?: boolean;
  error?: string;
};

export function loadPendingCheckout(): PendingCheckout | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCheckout;
    if (!parsed.sessionId) return null;
    if (Date.now() - parsed.startedAt > 2 * 60 * 60_000) {
      localStorage.removeItem(PENDING_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingCheckout(): void {
  localStorage.removeItem(PENDING_KEY);
}

async function invokeBilling(
  action: "checkout" | "portal" | "sync",
  extra?: Record<string, string>,
): Promise<BillingResponse> {
  if (!supabase) throw new Error("Supabase isn’t configured");
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.access_token) throw new Error("Sign in to buy Pro");

  const { data, error } = await supabase.functions.invoke<BillingResponse>("desktop-billing", {
    body: { action, ...extra },
  });
  if (error) throw new Error(error.message || "Billing request failed");
  if (data?.error) throw new Error(data.error);
  return data ?? {};
}

async function openExternal(url: string): Promise<void> {
  try {
    const { open } = await import("@tauri-apps/plugin-shell");
    await open(url);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function startDesktopCheckout(): Promise<void> {
  const data = await invokeBilling("checkout");
  if (!data.url) throw new Error("Checkout didn’t return a URL");
  if (data.sessionId) {
    localStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ sessionId: data.sessionId, startedAt: Date.now() } satisfies PendingCheckout),
    );
  }
  await openExternal(data.url);
}

export async function openDesktopPortal(): Promise<void> {
  const data = await invokeBilling("portal");
  if (!data.url) throw new Error("Portal didn’t return a URL");
  await openExternal(data.url);
}

/** Confirm a pending Stripe session, or no-op if nothing is waiting. */
export async function syncPendingCheckout(): Promise<boolean> {
  const pending = loadPendingCheckout();
  if (!pending) return false;
  const data = await invokeBilling("sync", { sessionId: pending.sessionId });
  if (data.isPro) {
    clearPendingCheckout();
    return true;
  }
  return false;
}
