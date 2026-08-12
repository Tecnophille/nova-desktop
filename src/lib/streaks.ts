/** Soft local streaks + celebration moments — Duolingo delight, Granola tone. */

export type StreakState = {
  focusStreakDays: number;
  lastFocusDateKey: string | null;
  pathStreakDays: number;
  lastPathDateKey: string | null;
  totalFocusMins: number;
  celebrations: number;
};

const KEY = "nova.desktop.streaks.v1";

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function yesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function load(): StreakState {
  try {
    return {
      focusStreakDays: 0,
      lastFocusDateKey: null,
      pathStreakDays: 0,
      lastPathDateKey: null,
      totalFocusMins: 0,
      celebrations: 0,
      ...JSON.parse(localStorage.getItem(KEY) ?? "{}"),
    };
  } catch {
    return {
      focusStreakDays: 0,
      lastFocusDateKey: null,
      pathStreakDays: 0,
      lastPathDateKey: null,
      totalFocusMins: 0,
      celebrations: 0,
    };
  }
}

function save(state: StreakState) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function getStreaks(): StreakState {
  return load();
}

function bumpDayStreak(last: string | null, current: number): number {
  const today = todayKey();
  const yday = yesterdayKey();
  if (last === today) return current;
  if (last === yday) return current + 1;
  return 1;
}

export function recordFocusComplete(mins: number): StreakState {
  const state = load();
  const today = todayKey();
  state.focusStreakDays = bumpDayStreak(state.lastFocusDateKey, state.focusStreakDays);
  state.lastFocusDateKey = today;
  state.totalFocusMins += mins;
  state.celebrations += 1;
  save(state);
  return state;
}

export function recordPathComplete(): StreakState {
  const state = load();
  const today = todayKey();
  state.pathStreakDays = bumpDayStreak(state.lastPathDateKey, state.pathStreakDays);
  state.lastPathDateKey = today;
  state.celebrations += 1;
  save(state);
  return state;
}

/** Soft chime — no external assets. */
export function playSoftChime() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(523.25, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(784.99, ctx.currentTime + 0.18);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.5);
    window.setTimeout(() => void ctx.close(), 700);
  } catch {
    /* ignore */
  }
}
