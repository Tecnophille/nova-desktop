import { useEffect, useRef, useState, type FormEvent } from "react";
import { streamChat, type ChatMessage } from "../../lib/edge";
import type { TodaySummary } from "../../lib/native";
import {
  loadChatHistory,
  saveChatHistory,
  type AppLimit,
  type FocusSession,
  type Task,
} from "../../lib/storage";

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "I’m Nova on your desk. I see live foreground apps on this PC. Ask for a focus plan, a boundary, or what to do next.",
  createdAt: new Date().toISOString(),
  source: "local",
};

function initialMessages(): ChatMessage[] {
  const saved = loadChatHistory();
  return saved.length > 0 ? saved : [WELCOME];
}

export function ChatView({
  summary,
  tasks,
  focusHistory,
  activeFocus,
  personality,
  isPro,
  limits,
  seedPrompt,
  onSeedConsumed,
}: {
  summary: TodaySummary | null;
  tasks: Task[];
  focusHistory: FocusSession[];
  activeFocus: boolean;
  personality?: string | null;
  isPro: boolean;
  limits?: AppLimit[];
  seedPrompt?: string | null;
  onSeedConsumed?: () => void;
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
        content: m.content,
        createdAt: m.createdAt,
        source: m.source,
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

    const placeholderId = `assistant-${Date.now()}`;
    setMessages((m) => [
      ...m,
      {
        id: placeholderId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
      },
    ]);

    const reply = await streamChat(
      trimmed,
      (partial) => {
        setMessages((m) =>
          m.map((msg) => (msg.id === placeholderId ? { ...msg, content: partial } : msg)),
        );
      },
      { summary, tasks, focusHistory, activeFocus, personality, isPro, limits },
    );

    setMessages((m) => m.map((msg) => (msg.id === placeholderId ? reply : msg)));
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

  const prompts = [
    "What should I protect next?",
    "Where did my attention go today?",
    "Draft a 50-minute focus plan",
  ];

  return (
    <div className="content chat-layout">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Coach</p>
          <h1>Talk with Nova</h1>
          <p className="mode-sub">Uses live desk capture on this PC. Thread stays on this machine.</p>
        </div>
        <button type="button" className="btn btn-quiet btn-small" onClick={clearThread}>
          New chat
        </button>
      </header>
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
        {messages.map((m) => (
          <article key={m.id} className={`bubble ${m.role}`}>
            <p>{m.content || (busy ? "…" : "")}</p>
            {m.role === "assistant" && m.source ? (
              <span className="src">{m.source === "edge" ? "Nova cloud" : "On-device"}</span>
            ) : null}
          </article>
        ))}
        <div ref={endRef} />
      </div>
      <form className="chat-compose" onSubmit={(e) => void onSend(e)}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Nova about your day…"
          disabled={busy}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
