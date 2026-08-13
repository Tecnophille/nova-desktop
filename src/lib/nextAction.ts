import { energySignal } from "./insights";
import { isEveningNow, isSleepSilent } from "./limits";
import type { TodaySummary } from "./native";
import { allQuestsDone, nextIncompleteQuest, type TodayQuestState } from "./path";
import { isLikelyDistractor } from "./protect";
import type { AppLimit, Intention, SchedulePrefs, Task } from "./storage";

export type NextGo =
  | "focus"
  | "limits"
  | "desk"
  | "coach"
  | "brief"
  | "evening"
  | "sleep"
  | "reset";

export type NextMove = {
  id: string;
  kicker: string;
  title: string;
  why: string;
  primary: string;
  go: NextGo;
  secondaryLabel?: string;
  secondaryGo?: NextGo;
  focusMins?: number;
  focusTitle?: string;
  protectLabel?: string;
};

function hasLimitFor(label: string, limits: AppLimit[]): boolean {
  const s = label.toLowerCase();
  return limits.some(
    (l) =>
      l.enabled &&
      (l.label.toLowerCase() === s ||
        l.target.toLowerCase() === s ||
        s.includes(l.label.toLowerCase()) ||
        s.includes(l.target.toLowerCase())),
  );
}

/** One next action from the whole day — path, desk, limits, energy, time. */
export function buildNextMove(opts: {
  summary: TodaySummary | null;
  focusActive: boolean;
  focusPaused: boolean;
  remainingSec: number;
  path: TodayQuestState;
  tasks: Task[];
  intentions: Intention[];
  limits: AppLimit[];
  sessionMins: number;
  focusTodayCount: number;
  schedule?: SchedulePrefs;
}): NextMove {
  const openTasks = opts.tasks.filter((t) => t.status !== "done");
  const openIntentions = opts.intentions.filter((i) => !i.done);
  const protecting = openIntentions[0]?.text ?? openTasks[0]?.title;
  const current = opts.summary?.currentApp ?? null;
  const energy = energySignal(opts.summary);

  if (opts.focusActive) {
    const left = Math.max(0, Math.floor(opts.remainingSec / 60));
    return {
      id: "focus-live",
      kicker: opts.focusPaused ? "Paused" : "In focus",
      title: opts.focusPaused ? "Pick the block back up" : "Stay with this block",
      why: `${left} min left${current ? ` · screen is on ${current}` : ""}.`,
      primary: opts.focusPaused ? "Resume timer" : "Open timer",
      go: "focus",
    };
  }

  if (current && opts.sessionMins >= 8 && isLikelyDistractor(current) && !hasLimitFor(current, opts.limits)) {
    return {
      id: "limit-stretch",
      kicker: "This stretch",
      title: `${opts.sessionMins} minutes on ${current}`,
      why: "A soft limit only reminds you — it does not close the app.",
      primary: "Set a soft limit",
      go: "limits",
      protectLabel: current,
      secondaryLabel: "Start focus instead",
      secondaryGo: "focus",
      focusMins: 25,
    };
  }

  if (opts.schedule && isSleepSilent(opts.schedule) && !opts.path.sleepDone) {
    return {
      id: "sleep",
      kicker: "Night",
      title: "Quiet the nudges for sleep",
      why: `Sleep silence runs from ${opts.schedule.sleepStartTime} to ${opts.schedule.sleepEndTime}. Optional — never guilt.`,
      primary: "Protect tonight",
      go: "sleep",
    };
  }

  if (opts.schedule && isEveningNow(opts.schedule) && !opts.path.eveningDone) {
    return {
      id: "evening",
      kicker: "Wind-down",
      title: "Close the work day",
      why: `Work ended at ${opts.schedule.workEndTime}. Mark evening when you’re done chasing the desk.`,
      primary: "Mark evening done",
      go: "evening",
      secondaryLabel: "One more short focus",
      secondaryGo: "reset",
      focusMins: 15,
      focusTitle: "Evening reset",
    };
  }

  const nextQ = nextIncompleteQuest(opts.path);
  if (nextQ?.id === "brief") {
    return {
      id: "brief",
      kicker: "Start here",
      title: "Get today’s note",
      why: "One headline from what this PC actually did — then you know what to protect.",
      primary: "Get today’s note",
      go: "brief",
    };
  }

  if (nextQ?.id === "boundary") {
    const top = opts.summary?.byApp.find(
      (a) => a.categoryId === "browser" || a.categoryId === "entertainment",
    );
    return {
      id: "boundary",
      kicker: "Limit",
      title: top ? `Limit ${top.displayName}` : "Set one soft limit",
      why: "Soft means Nova taps you near your daily minutes. You stay in control.",
      primary: top ? `Limit ${top.displayName}` : "Choose a limit",
      go: "limits",
      protectLabel: top?.displayName,
      secondaryLabel: "I’ll pick it myself",
      secondaryGo: "limits",
    };
  }

  if (protecting && opts.focusTodayCount === 0) {
    return {
      id: "protect-work",
      kicker: "Protect",
      title: `Work on “${protecting}”`,
      why: "25 quiet minutes is usually enough to start. Nova keeps listening in the background.",
      primary: "Start 25 minutes",
      go: "focus",
      focusMins: 25,
      focusTitle: protecting,
      secondaryLabel: "Open desk",
      secondaryGo: "desk",
    };
  }

  if (nextQ?.id === "focus") {
    return {
      id: "path-focus",
      kicker: "Today",
      title: protecting ? `One focus block on “${protecting}”` : "One focus block today",
      why: "Note → limit → focus. That is today’s loop.",
      primary: "Start 25 minutes",
      go: "focus",
      focusMins: 25,
      focusTitle: protecting,
    };
  }

  if (energy.level === "restless") {
    return {
      id: "reset",
      kicker: "Energy",
      title: "Attention is hopping",
      why: energy.body,
      primary: "15-minute reset",
      go: "reset",
      focusMins: 15,
      focusTitle: "Reset",
      secondaryLabel: "Ask Nova",
      secondaryGo: "coach",
    };
  }

  if (openTasks.length >= 2) {
    return {
      id: "desk",
      kicker: "Desk",
      title: `${openTasks.length} open tasks`,
      why: "Pick one, start a block — don’t hold them all in your head.",
      primary: "Open desk",
      go: "desk",
      secondaryLabel: protecting ? `Focus on “${protecting}”` : "Start focus",
      secondaryGo: "focus",
      focusMins: 25,
      focusTitle: protecting,
    };
  }

  if (allQuestsDone(opts.path)) {
    return {
      id: "clear",
      kicker: "Clear",
      title: "Today’s loop is done",
      why: "Start another focus block, or leave the desk quiet.",
      primary: "Another focus block",
      go: "focus",
      focusMins: 25,
      secondaryLabel: "Ask Nova",
      secondaryGo: "coach",
    };
  }

  return {
    id: "default",
    kicker: "Ready",
    title: current ? `Watching ${current}` : "This PC is being watched",
    why: "Use your apps as usual. When you want a limit or a quiet block, Nova is here.",
    primary: "Start 25 minutes",
    go: "focus",
    focusMins: 25,
    secondaryLabel: "What should I do next?",
    secondaryGo: "coach",
  };
}
