/** Quiet attention moments — Granola-depth journal, local-only. */

export type Moment = {
  id: string;
  text: string;
  mood: "calm" | "busy" | "restless" | "clear";
  createdAt: string;
};

const KEY = "nova.desktop.moments.v1";

function read(): Moment[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Moment[];
  } catch {
    return [];
  }
}

function write(items: Moment[]) {
  localStorage.setItem(KEY, JSON.stringify(items.slice(0, 60)));
}

export function loadMoments(): Moment[] {
  return read();
}

export function saveMoments(items: Moment[]): void {
  write(items);
}

export function addMoment(text: string, mood: Moment["mood"]): Moment {
  const item: Moment = {
    id: `moment-${crypto.randomUUID()}`,
    text: text.trim(),
    mood,
    createdAt: new Date().toISOString(),
  };
  write([item, ...read()]);
  return item;
}

export function removeMoment(id: string): void {
  write(read().filter((m) => m.id !== id));
}
