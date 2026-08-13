import { assembleDesktopContext, type DesktopContextOpts, type LlmContextPayload } from "./context";
import { supabase, supabaseAnonKey, supabaseUrl } from "./supabase";

export type CoachAction = {
  type: string;
  minutes?: number;
  target?: string;
  mins?: number;
  mode?: string;
  title?: string;
  screen?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  source?: "edge" | "local";
  actions?: CoachAction[];
  applied?: boolean;
  declined?: boolean;
};

export function visibleCoachText(text: string): string {
  if (!text) return "";
  let out = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/```[\s\S]*$/g, "")
    .replace(/\{[\s\S]*?"actions"\s*:\s*\[[\s\S]*\}/g, "")
    .trim();
  if (/^\s*[\{\[]/.test(out) && /"actions"\s*:/.test(out)) return "";
  if (/^json\b/i.test(out) && /"actions"\s*:/.test(out)) return "";
  return out;
}

export function proseFromCoach(text: string, actions?: CoachAction[]): string {
  const clean = visibleCoachText(text);
  if (clean) return clean;
  const a = actions?.[0];
  if (!a) return "";
  if (a.type === "start_focus") {
    return `Protect the next ${a.minutes ?? 25} minutes. One focus block, nothing else.`;
  }
  if (a.type === "set_limit") {
    return `Let’s put a ${a.mins ?? 45}m ${a.mode === "hard" ? "hard" : "soft"} limit on ${a.target || "that app"}.`;
  }
  if (a.type === "start_break") {
    return `Take ${a.minutes ?? 5} minutes off-screen, then come back to one task.`;
  }
  if (a.type === "create_task") {
    return `I’ll add “${a.title || "a task"}” so it doesn’t live only in your head.`;
  }
  return "Here’s the next move.";
}

export function extractCoachActions(text: string): CoachAction[] {
  const match =
    text.match(/```json\s*([\s\S]*?)```/) ?? text.match(/(\{[\s\S]*"actions"\s*:\s*\[[\s\S]*\}\s*\}?)/);
  if (!match?.[1]) return [];
  try {
    const parsed = JSON.parse(match[1]) as { actions?: CoachAction[] };
    return Array.isArray(parsed.actions) ? parsed.actions : [];
  } catch {
    return [];
  }
}

export function inferCoachActionFromAsk(message: string): CoachAction | null {
  const q = message.toLowerCase().replace(/[–—]/g, "-");
  if (/\bsuggest\b/.test(q) && !/\b(set|start|add|limit my|limit \w)/.test(q)) return null;

  const minsHit = q.match(/\b(15|20|25|30|45|50|90)\s*-?\s*minutes?\b/) ?? q.match(/\b(15|25|50)\b/);
  if (
    !/\blimit\b/.test(q) &&
    (/\bplan\b/.test(q) || /\bfocus\b/.test(q) || /\bsprint\b/.test(q) || /\bdeep work\b/.test(q)) &&
    (minsHit || /\b(start|begin|give me|let'?s)\b/.test(q))
  ) {
    return { type: "start_focus", minutes: minsHit ? Number(minsHit[1]) : 25 };
  }

  if (/\b(break|step away)\b/.test(q) && /\b(start|take|need)\b/.test(q)) {
    return { type: "start_break", minutes: 5 };
  }

  if (/\b(limit|block|cap|restrict)\b/.test(q)) {
    const minsMatch = q.match(/\b(\d{1,3})\s*(m|min|mins|minutes)?\b/);
    const mins = minsMatch ? Number(minsMatch[1]) : undefined;
    const stop = new Set([
      "it", "my", "the", "a", "an", "to", "on", "for", "me", "please", "this", "that",
      "app", "soft", "hard", "daily", "today", "now", "gentle", "help", "you", "can",
    ]);
    let target = "";
    const after = q.match(/\b(?:limit|block|cap|restrict)\s+(?:on\s+|for\s+)?([a-z][a-z0-9+._-]{1,40})/i);
    if (after && !stop.has(after[1].toLowerCase())) target = after[1];
    if (!target) {
      const named = q.match(
        /\b(clickup|chrome|discord|slack|teams|whatsapp|notion|figma|spotify|steam|youtube|instagram|tiktok|reddit|cursor|vscode|explorer)\b/i,
      );
      if (named) target = named[1];
    }
    if (!target) return null;
    return {
      type: "set_limit",
      target,
      mins: mins && mins >= 5 && mins <= 720 ? mins : undefined,
      mode: /\bhard\b/.test(q) ? "hard" : "soft",
    };
  }

  const task = q.match(/\b(?:add|create)\s+(?:a\s+)?(?:task|todo)\s*(?:to\s+|for\s+|called\s+|named\s+)?(.+)$/i);
  if (task?.[1]) {
    const title = task[1].replace(/[.?!]+$/, "").trim();
    if (title.length > 1) return { type: "create_task", title: title.slice(0, 80) };
  }
  return null;
}

export function coachActionLabel(action: CoachAction): string {
  if (action.type === "set_limit") {
    const mins = action.mins ?? 45;
    const mode = action.mode === "hard" ? "hard" : "soft";
    return `Set ${action.target || "this app"} to ${mins}m ${mode}`;
  }
  if (action.type === "start_focus") return `Start ${action.minutes ?? 25}m focus`;
  if (action.type === "start_break") return `Take a ${action.minutes ?? 5}m break`;
  if (action.type === "create_task") return `Add “${action.title || "a task"}”`;
  if (action.type === "open_focus" || action.screen === "focus") return "Open Focus";
  if (action.type === "open_attention" || action.screen === "attention") return "Open Limits";
  if (action.type === "open_tasks" || action.screen === "tasks") return "Open Desk";
  return "Do this";
}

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
  return `I'm with you on desktop. Today: ${ctx.today.totalMins}m tracked, ${ctx.tasks.open} open tasks, ${ctx.focus.todaySessions} focus sessions. Ask me to plan a focus block, clear distractions, or set a soft limit.`;
}

type CoachCallOpts = DesktopContextOpts & { isPro: boolean };

export async function sendChat(
  message: string,
  opts: CoachCallOpts,
): Promise<ChatMessage> {
  const context = assembleDesktopContext(opts);
  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) {
        const res = await supabase.functions.invoke<{ content?: string; actions?: CoachAction[] }>(
          "chat",
          {
            body: {
              message,
              context,
              entitlement: opts.isPro ? "pro" : "free",
            },
          },
        );
        const actions =
          Array.isArray(res.data?.actions) && res.data.actions.length
            ? res.data.actions
            : extractCoachActions(res.data?.content ?? "");
        const content = proseFromCoach(res.data?.content ?? "", actions);
        if (!res.error && (content || actions.length)) {
          return {
            id: `assistant-${Date.now()}`,
            role: "assistant",
            content: content || proseFromCoach("", actions),
            createdAt: new Date().toISOString(),
            source: "edge",
            actions: actions.length ? actions : undefined,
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
  opts: CoachCallOpts,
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
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok || !res.body) {
      return sendChat(message, opts);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let content = "";
    let fallback = false;
    let actions: CoachAction[] = [];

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
            actions?: CoachAction[];
          };
          if (evt.type === "content" && evt.delta) {
            content += evt.delta;
            onDelta(visibleCoachText(content));
          }
          if (evt.type === "done") {
            fallback = Boolean(evt.fallback);
            if (Array.isArray(evt.actions) && evt.actions.length) actions = evt.actions;
          }
        } catch {
          /* ignore malformed SSE */
        }
      }
    }

    if (!actions.length) actions = extractCoachActions(content);
    const clean = proseFromCoach(content, actions);
    if (!clean) return sendChat(message, opts);
    return {
      id: `assistant-${Date.now()}`,
      role: "assistant",
      content: clean,
      createdAt: new Date().toISOString(),
      source: fallback ? "local" : "edge",
      actions: actions.length ? actions : undefined,
    };
  } catch {
    return sendChat(message, opts);
  }
}

export async function fetchDayBrief(
  opts: CoachCallOpts & { mode?: "day" | "evening" },
): Promise<DayBrief> {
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
              : "Start a 25m Focus when you want a limit",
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
