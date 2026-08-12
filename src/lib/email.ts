import { supabase } from "./supabase";

export type EmailTemplateId =
  | "welcome"
  | "onboarding_complete"
  | "focus_streak";

export type SendEmailResult = {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  message?: string;
};

const ATTEMPTED_KEY = "nova.desktop.email.attempted.v1";

function attemptedMap(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(ATTEMPTED_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

function markAttempted(userId: string, template: EmailTemplateId) {
  const map = attemptedMap();
  map[`${userId}:${template}`] = true;
  localStorage.setItem(ATTEMPTED_KEY, JSON.stringify(map));
}

function wasAttempted(userId: string, template: EmailTemplateId): boolean {
  return Boolean(attemptedMap()[`${userId}:${template}`]);
}

/** Invoke Edge send-email with the current user JWT. */
export async function sendTransactionalEmail(
  template: EmailTemplateId,
  vars?: Record<string, string | number | boolean | null | undefined>,
): Promise<SendEmailResult> {
  if (!supabase) {
    return { ok: false, message: "Supabase not configured" };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.access_token) {
      return { ok: false, message: "No session — cannot send email yet" };
    }

    const { data, error } = await supabase.functions.invoke("send-email", {
      body: { template, vars },
    });

    if (error) {
      console.warn("send-email failed", template, error.message);
      return { ok: false, message: error.message };
    }

    if (data?.error) {
      return { ok: false, message: String(data.error) };
    }

    return {
      ok: true,
      skipped: Boolean(data?.skipped),
      reason: data?.reason ? String(data.reason) : undefined,
      message: data?.skipped
        ? `Skipped (${data?.reason ?? "already handled"})`
        : "Sent",
    };
  } catch (err) {
    console.warn("send-email error", template, err);
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not send email",
    };
  }
}

/**
 * Welcome once per user (client gate + server idempotency).
 * Safe to call on every first hydrate — server returns skipped if already sent.
 */
export async function ensureWelcomeEmail(
  userId: string,
  name?: string | null,
): Promise<SendEmailResult | null> {
  if (wasAttempted(userId, "welcome")) return null;
  // Brief delay so JWT/session is fully settled after sign-up.
  await new Promise((r) => setTimeout(r, 600));
  const result = await sendTransactionalEmail("welcome", { name: name ?? undefined });
  // Only gate retries when delivered or already handled server-side.
  if (result.ok) {
    markAttempted(userId, "welcome");
  }
  return result;
}

export async function sendOnboardingCompleteEmail(
  userId: string,
  name?: string | null,
): Promise<SendEmailResult> {
  markAttempted(userId, "onboarding_complete");
  return sendTransactionalEmail("onboarding_complete", { name: name ?? undefined });
}

export async function sendFocusStreakEmail(
  _userId: string,
  vars?: Record<string, string | number | boolean | null | undefined>,
): Promise<SendEmailResult> {
  return sendTransactionalEmail("focus_streak", vars);
}

export function isBrandNewAuthUser(createdAt: string | undefined): boolean {
  if (!createdAt) return false;
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return false;
  // 7 days — covers confirm-email lag; server still idempotent.
  return Date.now() - created < 7 * 24 * 60 * 60 * 1000;
}
