/** Today path / day arc — same loop as mobile Attention OS. */

export type TodayQuestId = "brief" | "boundary" | "focus";

export type TodayQuestState = {
  dateKey: string;
  briefDone: boolean;
  boundaryDone: boolean;
  focusDone: boolean;
  eveningDone: boolean;
  sleepDone: boolean;
  celebrated: boolean;
};

export type TodayQuestDef = {
  id: TodayQuestId;
  title: string;
  body: string;
  actionLabel: string;
  doneLabel: string;
};

export const TODAY_QUESTS: TodayQuestDef[] = [
  {
    id: "brief",
    title: "Read your brief",
    body: "One clear headline for the day.",
    actionLabel: "Mark brief read",
    doneLabel: "Brief done",
  },
  {
    id: "boundary",
    title: "Set one boundary",
    body: "Pick a distractor and put a soft (or hard) limit on it.",
    actionLabel: "Open limits",
    doneLabel: "Limit set",
  },
  {
    id: "focus",
    title: "One focus block",
    body: "At least 25 quiet minutes away from distractions.",
    actionLabel: "Start focus",
    doneLabel: "Focus done",
  },
];

export type DayArcStep = "brief" | "boundary" | "focus" | "evening" | "sleep";

export function emptyTodayState(dateKey: string): TodayQuestState {
  return {
    dateKey,
    briefDone: false,
    boundaryDone: false,
    focusDone: false,
    eveningDone: false,
    sleepDone: false,
    celebrated: false,
  };
}

export function localDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function questsDoneCount(state: TodayQuestState): number {
  return [state.briefDone, state.boundaryDone, state.focusDone].filter(Boolean).length;
}

export function allQuestsDone(state: TodayQuestState): boolean {
  return state.briefDone && state.boundaryDone && state.focusDone;
}

export function isQuestDone(state: TodayQuestState, id: TodayQuestId): boolean {
  if (id === "brief") return state.briefDone;
  if (id === "boundary") return state.boundaryDone;
  return state.focusDone;
}

export function nextIncompleteQuest(state: TodayQuestState): TodayQuestDef | null {
  for (const quest of TODAY_QUESTS) {
    if (!isQuestDone(state, quest.id)) return quest;
  }
  return null;
}

export function arcStepDone(state: TodayQuestState, step: DayArcStep): boolean {
  switch (step) {
    case "brief":
      return state.briefDone;
    case "boundary":
      return state.boundaryDone;
    case "focus":
      return state.focusDone;
    case "evening":
      return state.eveningDone;
    case "sleep":
      return state.sleepDone;
  }
}

const PATH_KEY = "nova.desktop.today_path.v1";

export function loadTodayPath(): TodayQuestState {
  try {
    const raw = localStorage.getItem(PATH_KEY);
    if (!raw) return emptyTodayState(localDateKey());
    const parsed = JSON.parse(raw) as TodayQuestState;
    const today = localDateKey();
    if (parsed.dateKey !== today) return emptyTodayState(today);
    return parsed;
  } catch {
    return emptyTodayState(localDateKey());
  }
}

export function saveTodayPath(state: TodayQuestState): void {
  localStorage.setItem(PATH_KEY, JSON.stringify(state));
}
