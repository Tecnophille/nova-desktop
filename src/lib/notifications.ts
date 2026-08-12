/** In-app notification center (local, persistent). */

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  kind: "system" | "focus" | "email" | "sync" | "coach" | "nudge";
};

const KEY = "nova.desktop.notifications.v1";
const listeners = new Set<() => void>();

function read(): AppNotification[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as AppNotification[];
  } catch {
    return [];
  }
}

function write(items: AppNotification[]) {
  localStorage.setItem(KEY, JSON.stringify(items.slice(0, 60)));
  listeners.forEach((l) => l());
}

export function getNotifications(): AppNotification[] {
  return read();
}

export function subscribeNotifications(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function pushNotification(input: {
  title: string;
  body: string;
  kind?: AppNotification["kind"];
}): AppNotification {
  const item: AppNotification = {
    id: `n-${crypto.randomUUID()}`,
    title: input.title,
    body: input.body,
    createdAt: new Date().toISOString(),
    read: false,
    kind: input.kind ?? "system",
  };
  write([item, ...read()]);
  return item;
}

export function markNotificationRead(id: string): void {
  write(read().map((n) => (n.id === id ? { ...n, read: true } : n)));
}

export function markAllNotificationsRead(): void {
  write(read().map((n) => ({ ...n, read: true })));
}

export function clearNotifications(): void {
  write([]);
}

export function unreadCount(): number {
  return read().filter((n) => !n.read).length;
}
