import { assembleDesktopContext, type LlmContextPayload } from "./context";
import type { TodaySummary } from "./native";
import { supabase, supabaseAnonKey, supabaseUrl } from "./supabase";
import type { AppLimit, FocusSession, Task } from "./storage";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  source?: "edge" | "local";
};

export type DayBrief = {
  headline: string;
  bullets: string[];
  primaryLabel?: string;
  kind: "day" | "evening";
};

function localCoachReply(text: string, ctx: LlmContextPayload): string {
  const q = text.toLowerCase();
  const deep = Math.round((ctx.today.deepWorkShare || 0) * 100);
  if (q.includes("focus") || q.includes("distract")) {
    return `You've logged ${ctx.today.totalMins}m on desktop today with ~${deep}% deep work. Protect the next 25 minutes — close Slack/Teams tabs and start one Focus block.`;
  }
  if (q.includes("break") || q.includes("tired")) {
    return `Take a 5-minute screen-off break, then return to one open task${ctx.tasks.top[0] ? ` (“${ctx.tasks.top[0]}”)` : ""}. Short resets beat doomscrolling.`;
  }
  return `I'm with you on desktop. Today: ${ctx.today.totalMins}m tracked, ${ctx.tasks.open} open tasks, ${ctx.focus.todaySessions} focus sessions. Ask me to plan a focus block, clear distractions, or draft a boundary message.`;
}

export async function sendChat(
  message: string,
  opts: {
    summary: TodaySummary | null;
    tasks: Task[];
    focusHistory: FocusSession[];
    activeFocus: boolean;
    personality?: string | null;
    isPro: boolean;
    limits?: AppLimit[];
  },
): Promise<ChatMessage> {
  const context = assembleDesktopContext(opts);
  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) {
        const res = await supabase.functions.invoke<{ content?: string }>("chat", {
          body: {
            message,
            context,
            entitlement: opts.isPro ? "pro" : "free",
          },
        });
        if (!res.error && res.data?.content) {
          return {
            id: `assistant-${Date.now()}`,
            role: "assistant",
            content: res.data.content,
            createdAt: new Date().toISOString(),
            source: "edge",
          };
        }
      }
    } catch (err) {
      console.warn("chat edge failed", err);
    }
  }

  return {
    id: `assistant-${Date.now()}`,
    role: "assistant",
    content: localCoachReply(message, context),
    createdAt: new Date().toISOString(),
    source: "local",
  };
}

export async function streamChat(
  message: string,
  onDelta: (partial: string) => void,
  opts: {
    summary: TodaySummary | null;
    tasks: Task[];
    focusHistory: FocusSession[];
    activeFocus: boolean;
    personality?: string | null;
    isPro: boolean;
    limits?: AppLimit[];
  },
): Promise<ChatMessage> {
  if (!supabase || !supabaseUrl) {
    const msg = await sendChat(message, opts);
    onDelta(msg.content);
    return msg;
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return sendChat(message, opts);

    const context = assembleDesktopContext(opts);
    const res = await fetch(`${supabaseUrl}/functions/v1/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({
        message,
        context,
        entitlement: opts.isPro ? "pro" : "free",
        stream: true,
      }),
    });

    if (!res.ok || !res.body) {
      return sendChat(message, opts);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let content = "";
    let fallback = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n");
      buffer = chunks.pop() ?? "";
      for (const line of chunks) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") continue;
        try {
          const evt = JSON.parse(payload) as {
            type: string;
            delta?: string;
            fallback?: boolean;
          };
          if (evt.type === "content" && evt.delta) {
            content += evt.delta;
            onDelta(content);
          }
          if (evt.type === "done") fallback = Boolean(evt.fallback);
        } catch {
          /* ignore malformed SSE */
        }
      }
    }

    if (!content) return sendChat(message, opts);
    return {
      id: `assistant-${Date.now()}`,
      role: "assistant",
      content,
      createdAt: new Date().toISOString(),
      source: fallback ? "local" : "edge",
    };
  } catch {
    return sendChat(message, opts);
  }
}

export async function fetchDayBrief(opts: {
  summary: TodaySummary | null;
  tasks: Task[];
  focusHistory: FocusSession[];
  activeFocus: boolean;
  personality?: string | null;
  isPro: boolean;
  mode?: "day" | "evening";
  limits?: AppLimit[];
}): Promise<DayBrief> {
  const mode = opts.mode ?? "day";
  const context = assembleDesktopContext(opts);
  const deep = Math.round((context.today.deepWorkShare || 0) * 100);
  const local: DayBrief = {
    kind: mode,
    headline:
      mode === "evening"
        ? context.today.totalMins > 0
          ? "Close the loop on this desk"
          : "Evening is quiet so far"
        : context.today.totalMins > 0
          ? "Protect one deep-work stretch"
          : "Nova is learning your desk day",
    bullets:
      context.today.totalMins > 0
        ? [
            `${context.today.totalMins}m tracked · ~${deep}% deep work`,
            context.tasks.open
              ? `${context.tasks.open} open tasks — lead with “${context.tasks.top[0]}”`
              : "No open tasks yet — add one when you’re ready",
            context.focus.active
              ? "Focus session is live"
              : "Start a 25m Focus when you want a boundary",
          ]
        : [
            "Keep working — foreground apps will appear as soon as Nova samples them",
            "Your timeline stays on this PC by default",
            "Ask Nova anytime for a focus plan",
          ],
    primaryLabel: context.focus.active ? "View focus" : "Start focus",
  };

  if (!supabase) return local;
  if (mode === "evening" && !opts.isPro) return local;

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.access_token) return local;

    const res = await supabase.functions.invoke<{
      headline?: string;
      bullets?: string[];
      primaryLabel?: string;
    }>("day-brief", {
      body: {
        mode,
        context,
        localBrief: {
          headline: local.headline,
          bullets: local.bullets,
        },
        entitlement: opts.isPro ? "pro" : "free",
      },
    });

    if (res.error || !res.data?.headline) return local;
    return {
      kind: mode,
      headline: res.data.headline,
      bullets: res.data.bullets?.length ? res.data.bullets.slice(0, 3) : local.bullets,
      primaryLabel: res.data.primaryLabel ?? local.primaryLabel,
    };
  } catch {
    return local;
  }
}
