import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  coachActionLabel,
  extractCoachActions,
  inferCoachActionFromAsk,
  proseFromCoach,
  streamChat,
  visibleCoachText,
  type ChatMessage,
  type CoachAction,
} from "../../lib/edge";
import { voiceLabel } from "../../lib/personality";
import { TeachLoop } from "../delight/TeachLoop";
import type { TodaySummary, WeekDay } from "../../lib/native";
import {
  loadChatHistory,
  saveChatHistory,
  type AppLimit,
  type FocusSession,
  type Task,
} from "../../lib/storage";
import { CoachMarkdown } from "./CoachMarkdown";
import { ThinkingStatus } from "./ThinkingStatus";

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "I’m Nova on this PC. I watch what’s in front of you. Ask for the next move, a focus plan, or a soft limit.",
  createdAt: new Date().toISOString(),
  source: "local",
};

function initialMessages(): ChatMessage[] {
  const saved = loadChatHistory();
  return saved.length > 0
    ? saved.map((m) => {
        const actions = m.actions?.length ? m.actions : extractCoachActions(m.content);
        return {
          ...m,
          content: proseFromCoach(m.content, actions),
          actions: actions.length ? actions : undefined,
          applied: m.applied,
          declined: m.declined,
        };
      })
    : [WELCOME];
}

export function ChatView({
  summary,
  tasks,
  focusHistory,
  activeFocus,
  personality,
  isPro,
  limits,
  occupation,
  workStartTime,
  workEndTime,
  sessionMins,
  week,
  seedPrompt,
  onSeedConsumed,
  onAction,
}: {
  summary: TodaySummary | null;
  tasks: Task[];
  focusHistory: FocusSession[];
  activeFocus: boolean;
  personality?: string | null;
  isPro: boolean;
  limits?: AppLimit[];
  occupation?: string | null;
  workStartTime?: string | null;
  workEndTime?: string | null;
  sessionMins?: number;
  week?: WeekDay[];
  seedPrompt?: string | null;
  onSeedConsumed?: () => void;
  onAction?: (action: CoachAction, opts?: { navigate?: boolean }) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const sendingSeed = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    saveChatHistory(
      messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: visibleCoachText(m.content),
        createdAt: m.createdAt,
        source: m.source,
        actions: m.actions,
        applied: m.applied,
        declined: m.declined,
      })),
    );
  }, [messages]);

  useEffect(() => {
    if (!seedPrompt || busy || sendingSeed.current) return;
    setInput(seedPrompt);
    onSeedConsumed?.();
  }, [seedPrompt, busy, onSeedConsumed]);

  async function sendText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setInput("");
    setBusy(true);

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((m) => [...m, userMsg]);

    const intended = inferCoachActionFromAsk(trimmed);

    const placeholderId = `assistant-${Date.now()}`;
    setMessages((m) => [
      ...m,
      {
        id: placeholderId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
        actions: intended ? [intended] : undefined,
      },
    ]);

    const reply = await streamChat(
      trimmed,
      (partial) => {
        setMessages((m) =>
          m.map((msg) =>
            msg.id === placeholderId ? { ...msg, content: visibleCoachText(partial) } : msg,
          ),
        );
      },
      {
        summary,
        tasks,
        focusHistory,
        activeFocus,
        personality,
        isPro,
        limits,
        occupation,
        workStartTime,
        workEndTime,
        sessionMins,
        week,
      },
    );

    const action = reply.actions?.[0] ?? intended ?? undefined;
    setMessages((m) =>
      m.map((msg) =>
        msg.id === placeholderId
          ? {
              ...reply,
              id: placeholderId,
              content:
                visibleCoachText(reply.content) ||
                proseFromCoach(reply.content, action ? [action] : undefined),
              actions: action ? [action] : undefined,
            }
          : msg,
      ),
    );
    setBusy(false);
  }

  async function onSend(e: FormEvent) {
    e.preventDefault();
    await sendText(input);
  }

  function clearThread() {
    setMessages([WELCOME]);
    saveChatHistory([]);
  }

  function confirmAction(id: string, action: CoachAction) {
    onAction?.(action, { navigate: action.type !== "set_limit" });
    setMessages((m) => m.map((msg) => (msg.id === id ? { ...msg, applied: true, declined: false } : msg)));
  }

  function declineAction(id: string) {
    setMessages((m) => m.map((msg) => (msg.id === id ? { ...msg, declined: true } : msg)));
  }

  const prompts = [
    "What should I do next?",
    "Suggest a gentle limit",
    "Give me a 25-minute plan",
  ];

  return (
    <div className="content chat-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Coach · {voiceLabel(personality)}</p>
          <h1>Ask what to do next</h1>
          <p className="mode-sub">Nova can see this PC. Confirm before it acts. Chat stays on this machine.</p>
        </div>
        <button type="button" className="btn btn-quiet btn-small" onClick={clearThread}>
          New chat
        </button>
      </header>
      {messages.length <= 1 ? (
        <div className="empty-teach">
          <TeachLoop scene="coach" size="sm" caption="Confirm the chip before Nova sets a limit or starts focus." />
        </div>
      ) : null}
      <div className="chat-prompts">
        {prompts.map((p) => (
          <button
            key={p}
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => void sendText(p)}
          >
            {p}
          </button>
        ))}
      </div>
      <div className="chat-thread">
        {messages.map((m, idx) => {
          const pending =
            busy &&
            m.role === "assistant" &&
            !m.content.trim() &&
            !m.applied &&
            !m.actions?.length &&
            idx === messages.length - 1;
          if (pending) {
            const prompt = messages[idx - 1]?.role === "user" ? messages[idx - 1].content : undefined;
            return <ThinkingStatus key={m.id} prompt={prompt} />;
          }
          const action = m.role === "assistant" ? m.actions?.[0] : undefined;
          return (
            <article key={m.id} className={`bubble ${m.role}`}>
              {m.role === "assistant" ? (
                <CoachMarkdown text={proseFromCoach(m.content, m.actions)} />
              ) : (
                <p>{m.content}</p>
              )}
              {action && onAction && !m.declined ? (
                <div className="chat-action">
                  {m.applied ? (
                    <>
                      <span className="chat-action-done">Done · {coachActionLabel(action)}</span>
                      {action.type === "set_limit" ? (
                        <button
                          type="button"
                          className="chip"
                          onClick={() => onAction({ type: "open_attention" })}
                        >
                          View Limits
                        </button>
                      ) : null}
                      {action.type === "start_focus" || action.type === "start_break" ? (
                        <button
                          type="button"
                          className="chat-action-chip"
                          onClick={() => onAction({ type: "open_focus" }, { navigate: true })}
                        >
                          Open Focus
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="chat-action-chip"
                        onClick={() => confirmAction(m.id, action)}
                      >
                        {coachActionLabel(action)}
                      </button>
                      <button type="button" className="linkish" onClick={() => declineAction(m.id)}>
                        Not now
                      </button>
                    </>
                  )}
                </div>
              ) : m.declined && action ? (
                <div className="chat-action">
                  <span className="chat-action-skip">Skipped · {coachActionLabel(action)}</span>
                </div>
              ) : null}
              {m.role === "assistant" && m.source ? (
                <span className="src">{m.source === "edge" ? "Nova cloud" : "On-device"}</span>
              ) : null}
            </article>
          );
        })}
        <div ref={endRef} />
      </div>
      <form className="chat-compose" onSubmit={(e) => void onSend(e)}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={busy ? "Nova is thinking…" : "Ask Nova about your day…"}
          disabled={busy}
        />
        <button
          type="submit"
          className={busy ? "btn nova-think-btn" : "btn btn-primary"}
          disabled={busy || !input.trim()}
        >
          {busy ? "Thinking" : "Send"}
        </button>
      </form>
    </div>
  );
}
