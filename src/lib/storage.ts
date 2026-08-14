/** Tiny typed localStorage helpers — no seed / mock product data. */

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export type TaskStatus = "review" | "progress" | "done";

export type Task = {
  id: string;
  title: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
};

export type FocusSession = {
  id: string;
  title: string;
  durationMin: number;
  startedAt: string;
  endedAt: string | null;
  completed: boolean;
  lockApp?: string | null;
};

export type Intention = {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
};

export type ChatMessageStored = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  source?: "edge" | "local";
  actions?: Array<{
    type: string;
    minutes?: number;
    target?: string;
    mins?: number;
    mode?: string;
    title?: string;
    screen?: string;
  }>;
  applied?: boolean;
  declined?: boolean;
};

export type EnforcementMode = "soft" | "hard" | "off";
export type LimitSchedule = "always" | "weekdays" | "evenings";
export type SoftEscalationLevel = 0 | 1 | 2 | 3;
export type SoftNudgeAction = "close" | "extend" | "switch" | "review" | "focus";
export type LimitTargetKind = "app" | "category";

export type LockScope = "minutes" | "today" | "until";

export type AppLimit = {
  id: string;
  kind: LimitTargetKind;
  target: string;
  label: string;
  softDailyMins: number;
  hardDailyMins?: number;
  sessionMins?: number;
  mode: EnforcementMode;
  enabled: boolean;
  schedule: LimitSchedule;
  lockScope?: LockScope;
  untilDate?: string;
};

export type ActiveNudge = {
  id: string;
  limitId: string;
  target: string;
  label: string;
  kind: "soft" | "hard";
  level: SoftEscalationLevel;
  title: string;
  body: string;
  trigger: "daily" | "session" | "focus_gate";
  createdAt: string;
  usedMins: number;
  softMins: number;
  hardMins?: number;
};

export type NudgeRuntime = {
  softCountByDay: Record<string, number>;
  lastShown: Record<string, string>;
  softExtendUntil: Record<string, string>;
  hardUnlockUntil: Record<string, string>;
};

export type SchedulePrefs = {
  workStartTime: string;
  workEndTime: string;
  sleepStartTime: string;
  sleepEndTime: string;
};

const TASKS_KEY = "nova.desktop.tasks.v1";
const FOCUS_KEY = "nova.desktop.focus.v1";
const INTENTIONS_KEY = "nova.desktop.intentions.v1";
const CHAT_KEY = "nova.desktop.chat.v1";
const LIMITS_KEY = "nova.desktop.limits.v1";
const NUDGE_KEY = "nova.desktop.nudge_runtime.v1";
const SCHEDULE_KEY = "nova.desktop.schedule.v1";

export function loadTasks(): Task[] {
  return readJson<Task[]>(TASKS_KEY, []);
}

export function saveTasks(tasks: Task[]): void {
  writeJson(TASKS_KEY, tasks);
}

export function loadFocusHistory(): FocusSession[] {
  return readJson<FocusSession[]>(FOCUS_KEY, []);
}

export function saveFocusHistory(sessions: FocusSession[]): void {
  writeJson(FOCUS_KEY, sessions.slice(0, 40));
}

export function loadIntentions(): Intention[] {
  return readJson<Intention[]>(INTENTIONS_KEY, []);
}

export function saveIntentions(items: Intention[]): void {
  writeJson(INTENTIONS_KEY, items.slice(0, 20));
}

export function loadChatHistory(): ChatMessageStored[] {
  return readJson<ChatMessageStored[]>(CHAT_KEY, []);
}

export function saveChatHistory(items: ChatMessageStored[]): void {
  writeJson(CHAT_KEY, items.slice(-40));
}

export function loadLimits(): AppLimit[] {
  return readJson<AppLimit[]>(LIMITS_KEY, []);
}

export function saveLimits(items: AppLimit[]): void {
  writeJson(LIMITS_KEY, items.slice(0, 40));
}

export function loadNudgeRuntime(): NudgeRuntime {
  return readJson<NudgeRuntime>(NUDGE_KEY, {
    softCountByDay: {},
    lastShown: {},
    softExtendUntil: {},
    hardUnlockUntil: {},
  });
}

export function saveNudgeRuntime(runtime: NudgeRuntime): void {
  writeJson(NUDGE_KEY, runtime);
}

export function loadSchedulePrefs(): SchedulePrefs {
  const defaults: SchedulePrefs = {
    workStartTime: "09:00",
    workEndTime: "17:00",
    sleepStartTime: "22:00",
    sleepEndTime: "07:00",
  };
  const stored = readJson<Partial<SchedulePrefs>>(SCHEDULE_KEY, {});
  return {
    workStartTime: stored.workStartTime || defaults.workStartTime,
    workEndTime: stored.workEndTime || defaults.workEndTime,
    sleepStartTime: stored.sleepStartTime || defaults.sleepStartTime,
    sleepEndTime: stored.sleepEndTime || defaults.sleepEndTime,
  };
}

export function saveSchedulePrefs(prefs: SchedulePrefs): void {
  writeJson(SCHEDULE_KEY, prefs);
}

export function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
