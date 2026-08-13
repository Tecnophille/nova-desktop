/** Behavior graph — what you did after nudges and recaps. Coach uses this. */

export type NudgeResponse =
  | "dismissed"
  | "extended"
  | "focused"
  | "coached"
  | "unlocked"
  | "stayed";

export type LedgerEntry = {
  id: string;
  kind: "nudge" | "recap" | "recover";
  label: string;
  response?: NudgeResponse;
  note?: string;
  createdAt: string;
};

const KEY = "nova.desktop.ledger.v1";

function read(): LedgerEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as LedgerEntry[];
  } catch {
    return [];
  }
}

function write(items: LedgerEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(items.slice(0, 80)));
}

export function loadLedger(): LedgerEntry[] {
  return read();
}

export function pushLedger(entry: Omit<LedgerEntry, "id" | "createdAt">): LedgerEntry {
  const item: LedgerEntry = {
    ...entry,
    id: `led-${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };
  write([item, ...read()]);
  return item;
}

export function recentLedgerLines(limit = 6): string[] {
  return read()
    .slice(0, limit)
    .map((e) => {
      const when = new Date(e.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (e.kind === "nudge") return `${when} nudge ${e.label}: ${e.response ?? "shown"}`;
      if (e.kind === "recap") return `${when} recap: ${e.note ?? e.label}`;
      return `${when} recovered from ${e.label}`;
    });
}
