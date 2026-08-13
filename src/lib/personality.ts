export const VOICES = [
  {
    id: "calm",
    label: "Calm",
    blurb: "Quiet and clear. No guilt.",
    sample: "Protect the next 25 minutes. That’s enough for now.",
  },
  {
    id: "warm",
    label: "Warm",
    blurb: "Encouraging, still honest.",
    sample: "You’ve already started. One quiet block and you’re back.",
  },
  {
    id: "direct",
    label: "Direct",
    blurb: "Short. No extra words.",
    sample: "Browser’s running long. Start focus or set a limit.",
  },
  {
    id: "challenger",
    label: "Challenger",
    blurb: "Pushes you — never shames.",
    sample: "You named the brief. Protect it now, not after one more tab.",
  },
] as const;

export type VoiceId = (typeof VOICES)[number]["id"];

export function normalizePersonality(raw?: string | null): VoiceId {
  const s = (raw ?? "calm").toLowerCase();
  if (s.includes("direct")) return "direct";
  if (s.includes("warm")) return "warm";
  if (s.includes("challeng")) return "challenger";
  return "calm";
}

export function voiceLabel(raw?: string | null): string {
  return VOICES.find((v) => v.id === normalizePersonality(raw))?.label ?? "Calm";
}
