import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { StatusPage } from "./features/status/StatusPage";
import { AuthScreen } from "./features/auth/AuthScreen";
import { BuddyView } from "./features/buddy/BuddyView";
import { ChatView } from "./features/chat/ChatView";
import { MomentsPanel } from "./features/moments/MomentsPanel";
import { DeskView } from "./features/desk/DeskView";
import { FocusView } from "./features/focus/FocusView";
import { NowView } from "./features/home/NowView";
import { LimitsView } from "./features/limits/LimitsView";
import { CommandPalette, type PaletteAction } from "./features/command/CommandPalette";
import { CelebrationBurst, type Celebration } from "./features/delight/CelebrationBurst";
import { BreathGate } from "./features/focus/BreathGate";
import { FocusRecap } from "./features/focus/FocusRecap";
import { RecoverCard } from "./features/focus/RecoverCard";
import { QuickMoment } from "./features/moments/QuickMoment";
import { AccountView } from "./features/you/AccountView";
import { ActivityView } from "./features/you/ActivityView";
import { DevicesView } from "./features/you/DevicesView";
import { PersonalizeView } from "./features/you/PersonalizeView";
import { SoftNudgeOverlay } from "./features/nudges/NudgeOverlays";
import { NotificationBell } from "./features/notifications/NotificationBell";
import { ToastHost, useToastBridge } from "./features/notifications/ToastHost";
import { OnboardingFlow } from "./features/onboarding/OnboardingFlow";
import { useSchedule } from "./hooks/useSchedule";
import { ProtectView } from "./features/protect/ProtectView";
import { PaywallView } from "./features/paywall/PaywallView";
import { PrivacyView } from "./features/privacy/PrivacyView";
import { ReportView } from "./features/report/ReportView";
import { useAuth } from "./hooks/useAuth";
import { useFocus } from "./hooks/useFocus";
import { useForegroundSession } from "./hooks/useForegroundSession";
import { useIntentions } from "./hooks/useIntentions";
import { useLimits } from "./hooks/useLimits";
import { isEveningNow } from "./lib/limits";
import { useNudgeEngine } from "./hooks/useNudgeEngine";
import { useNotifications } from "./hooks/useNotifications";
import { useTasks } from "./hooks/useTasks";
import { useToday } from "./hooks/useToday";
import { useTodayPath } from "./hooks/useTodayPath";
import { sendFocusStreakEmail } from "./lib/email";
import { fetchDayBrief, type CoachAction, type DayBrief } from "./lib/edge";
import { allQuestsDone } from "./lib/path";
import {
  getStreaks,
  playSoftChime,
  recordFocusComplete,
  recordPathComplete,
  type StreakState,
} from "./lib/streaks";
import { pushLedger } from "./lib/ledger";
import { buildNextMove, type NextGo, type NextMove } from "./lib/nextAction";
import { inferLimitFromLabel, recapPullIsDistracting } from "./lib/protect";
import { normalizePersonality, voiceLabel } from "./lib/personality";
import {
  breathEnabled,
  DAILY_TIPS,
  dismissHowItWorks,
  dismissTitlePrompt,
  howItWorksDismissed,
  markDailyTipShown,
  shouldShowDailyTip,
  soundEnabled,
  titlePromptDismissed,
} from "./lib/prefs";
import { supabase } from "./lib/supabase";
import { loadSchedulePrefs, type FocusSession } from "./lib/storage";
import { ensureNotificationPermission, systemNotify } from "./lib/systemNotify";
import {
  hideHardOverlay,
  onHardOverlayAction,
  onHardOverlayReady,
  revealMainWindow,
  showHardOverlay,
} from "./lib/hardOverlay";

type Mode =
  | "now"
  | "focus"
  | "desk"
  | "limits"
  | "coach"
  | "report"
  | "buddy"
  | "paywall"
  | "settings";

type NavId = "now" | "protect" | "coach" | "settings";

const NAV: Array<{ id: NavId; label: string; hint: string }> = [
  { id: "now", label: "Watch", hint: "What's taking time" },
  { id: "protect", label: "Protect", hint: "Focus + limits" },
  { id: "coach", label: "Coach", hint: "Ask Nova" },
  { id: "settings", label: "You", hint: "Account & privacy" },
];

function navActive(mode: Mode): NavId {
  if (mode === "focus" || mode === "limits") return "protect";
  if (mode === "coach") return "coach";
  if (mode === "settings" || mode === "paywall" || mode === "report" || mode === "buddy") return "settings";
  return "now";
}

function Shell() {
  const auth = useAuth();
  const today = useToday();
  const tasks = useTasks();
  const intentions = useIntentions();
  const limitsApi = useLimits();
  const schedule = useSchedule();
  const path = useTodayPath();
  const notifs = useNotifications();
  const toast = useToastBridge();
  const notify = notifs.notify;
  const [mode, setMode] = useState<Mode>("now");
  const [brief, setBrief] = useState<DayBrief | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    "privacy" | "account" | "report" | "buddy" | "pro" | "personalize" | "activity" | "devices"
  >("privacy");
  const [personalityDraft, setPersonalityDraft] = useState(() =>
    normalizePersonality(null),
  );
  const [online, setOnline] = useState(navigator.onLine);
  const [coachSeed, setCoachSeed] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [streaks, setStreaks] = useState<StreakState>(() => getStreaks());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickMoment, setQuickMoment] = useState(false);
  const [recap, setRecap] = useState<FocusSession | null>(null);
  const [recover, setRecover] = useState<{ pull: string; note: string } | null>(null);
  const [breathPending, setBreathPending] = useState<{
    mins: number;
    title: string;
    lockApp?: string | null;
  } | null>(null);
  const [showHow, setShowHow] = useState(() => !howItWorksDismissed());
  const [showTitlePrompt, setShowTitlePrompt] = useState(() => !titlePromptDismissed());
  const briefFailNoted = useRef(false);
  const pathCelebrated = useRef(false);

  const celebrate = useCallback((kind: Celebration["kind"], title: string, body: string) => {
    if (soundEnabled()) playSoftChime();
    setCelebration({ id: crypto.randomUUID(), kind, title, body });
  }, []);

  const finishFocusRewards = useCallback(
    (session: FocusSession, recap?: { note: string; pull: string }) => {
      path.completeQuest("focus");
      const nextStreak = recordFocusComplete(session.durationMin);
      setStreaks(nextStreak);
      notify(
        recap ? "Loop closed" : "Focus complete",
        recap
          ? `${session.durationMin}m · ${recap.pull}`
          : `${session.durationMin}m protected — ${session.title}`,
        "focus",
      );
      toast.showToast(
        recap ? "Loop closed" : "Focus complete",
        recap
          ? recapPullIsDistracting(recap.pull)
            ? `You named ${recap.pull}. Set a limit while it’s fresh.`
            : `${session.durationMin} minutes + recap.`
          : `${session.durationMin} minutes locked in.`,
      );
      void systemNotify(
        recap ? "Loop closed" : "Focus complete",
        `${session.durationMin}m protected · ${nextStreak.focusStreakDays}d focus streak`,
      );
      celebrate(
        "focus",
        recap ? "Loop closed" : `${session.durationMin} minutes protected`,
        recap
          ? recapPullIsDistracting(recap.pull)
            ? `You named ${recap.pull}. Set a limit while it’s fresh.`
            : recap.note && recap.note !== session.title
              ? recap.note
              : "Clean recap. That’s the signature."
          : nextStreak.focusStreakDays > 1
            ? `Focus streak: ${nextStreak.focusStreakDays} days. Keep the arc going.`
            : "One clean block. Watch · Protect · Coach — that’s the loop.",
      );
      if (auth.session?.user) {
        void sendFocusStreakEmail(auth.session.user.id, {
          name: auth.profile?.full_name,
          minutes: session.durationMin,
        });
      }
    },
    [auth.profile?.full_name, auth.session?.user, celebrate, notify, path, toast],
  );

  const onFocusCompleted = useCallback(
    (session: FocusSession) => {
      if (session.completed) setRecap(session);
      else finishFocusRewards(session);
    },
    [finishFocusRewards],
  );

  const focus = useFocus(onFocusCompleted);
  const fgSession = useForegroundSession(today.summary?.currentApp ?? null);

  const onNudgeNotify = useCallback(
    (title: string, body: string) => {
      notify(title, body, "nudge");
      toast.showToast(title, body);
    },
    [notify, toast],
  );

  const nudges = useNudgeEngine({
    limits: limitsApi.limits,
    focusActive: focus.isRunning,
    focusLockApp: focus.active?.lockApp ?? null,
    onNotify: onNudgeNotify,
  });

  const hardNudgeRef = useRef(nudges.active);
  hardNudgeRef.current = nudges.active;
  const nudgesApiRef = useRef(nudges);
  nudgesApiRef.current = nudges;

  useEffect(() => {
    if (nudges.active?.kind === "hard") {
      void showHardOverlay(nudges.active);
      return;
    }
    void hideHardOverlay();
  }, [nudges.active]);

  // Auto-mark boundary quest when a limit exists
  useEffect(() => {
    if (limitsApi.limits.some((l) => l.enabled) && !path.state.boundaryDone) {
      path.completeQuest("boundary");
    }
  }, [limitsApi.limits, path.state.boundaryDone, path.completeQuest]);

  useEffect(() => {
    const done = allQuestsDone(path.state);
    if (done && !pathCelebrated.current) {
      // Only celebrate when we just completed (not on reload of already-done day)
      const justFinished =
        path.state.focusDone && path.state.briefDone && path.state.boundaryDone;
      if (justFinished && path.state.celebrated) {
        // path.persist already flipped celebrated; skip reload noise by keying on sessionStorage
        const key = `nova.cele.path.${path.state.dateKey}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          const next = recordPathComplete();
          setStreaks(next);
          celebrate(
            "path",
            "Today’s path is complete",
            next.pathStreakDays > 1
              ? `${next.pathStreakDays}-day path streak. Evening and sleep are optional next.`
              : "Note · limit · focus. That’s today’s loop.",
          );
          void systemNotify("Today complete", "Note, limit, and focus — locked for today.");
        }
      }
      pathCelebrated.current = true;
    }
    if (!done) pathCelebrated.current = false;
  }, [path.state, celebrate]);

  // Once-a-day system tip
  useEffect(() => {
    if (!auth.session) return;
    void ensureNotificationPermission();
  }, [auth.session]);

  useEffect(() => {
    if (!auth.session || !shouldShowDailyTip()) return;
    const tip = DAILY_TIPS[new Date().getDate() % DAILY_TIPS.length]!;
    markDailyTipShown();
    notify("Nova tip", tip, "system");
    void systemNotify("Nova tip", tip);
  }, [auth.session, notify]);

  useEffect(() => {
    if (auth.profile?.ai_personality) {
      setPersonalityDraft(normalizePersonality(auth.profile.ai_personality));
    }
  }, [auth.profile?.ai_personality]);

  const scheduleHydratedFor = useRef<string | null>(null);
  useEffect(() => {
    const p = auth.profile;
    if (!p?.id || scheduleHydratedFor.current === p.id) return;
    if (!p.work_end_time && !p.sleep_start_time) return;
    scheduleHydratedFor.current = p.id;
    schedule.hydrate({
      workStartTime: p.work_start_time ?? undefined,
      workEndTime: p.work_end_time ?? undefined,
      sleepStartTime: p.sleep_start_time ?? undefined,
      sleepEndTime: p.sleep_end_time ?? undefined,
    });
  }, [auth.profile, schedule.hydrate]);

  const needsOnboarding =
    Boolean(auth.session) && auth.profile?.onboarding_completed !== true;

  const summaryRef = useRef(today.summary);
  const tasksRef = useRef(tasks.tasks);
  const focusHistoryRef = useRef(focus.history);
  const focusRunningRef = useRef(focus.isRunning);
  const limitsRef = useRef(limitsApi.limits);
  summaryRef.current = today.summary;
  tasksRef.current = tasks.tasks;
  focusHistoryRef.current = focus.history;
  focusRunningRef.current = focus.isRunning;
  limitsRef.current = limitsApi.limits;

  const refreshBrief = useCallback(async (): Promise<DayBrief | null> => {
    if (!auth.session || needsOnboarding) return null;
    setBriefBusy(true);
    try {
      const next = await fetchDayBrief({
        summary: summaryRef.current,
        tasks: tasksRef.current,
        focusHistory: focusHistoryRef.current,
        activeFocus: focusRunningRef.current,
        personality: auth.profile?.ai_personality,
        isPro: auth.isPro,
        mode: isEveningNow(schedule.prefs) ? "evening" : "day",
        limits: limitsRef.current,
        occupation: auth.profile?.occupation,
        workStartTime: schedule.prefs.workStartTime,
        workEndTime: schedule.prefs.workEndTime,
        sessionMins: fgSession.sessionMins,
        week: today.week,
      });
      setBrief(next);
      briefFailNoted.current = false;
      return next;
    } catch {
      if (!briefFailNoted.current) {
        briefFailNoted.current = true;
        notify("Brief unavailable", "Couldn’t reach Nova cloud — try Refresh later.", "coach");
      }
      return null;
    } finally {
      setBriefBusy(false);
    }
  }, [
    auth.isPro,
    auth.profile?.ai_personality,
    auth.profile?.occupation,
    auth.session,
    fgSession.sessionMins,
    needsOnboarding,
    notify,
    schedule.prefs,
    today.week,
  ]);

  useEffect(() => {
    if (brief?.headline && !path.state.briefDone) {
      path.completeQuest("brief");
    }
  }, [brief?.headline, path.state.briefDone, path.completeQuest]);

  // Stable brief cadence — do NOT depend on polling summary objects (that freezes nav).
  useEffect(() => {
    if (!auth.session || needsOnboarding) return;
    void refreshBrief();
    const id = window.setInterval(() => void refreshBrief(), 15 * 60_000);
    return () => window.clearInterval(id);
  }, [auth.session?.user.id, needsOnboarding, refreshBrief]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => {
      setOnline(false);
      toast.showToast("Offline", "Chat and email need a connection.");
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [toast]);

  useEffect(() => {
    if (!today.summary || today.summary.totalMs < 60_000) return;
    const key = "nova.desktop.tip.first_capture";
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    notify(
      "Desktop attention is live",
      "Nova is sampling foreground apps on this PC. Timelines stay local by default.",
      "system",
    );
  }, [notify, today.summary]);

  const go = useCallback((next: Mode) => {
    setMode(next);
  }, []);

  const openCoach = useCallback((prompt?: string) => {
    setCoachSeed(prompt ?? null);
    setMode("coach");
  }, []);

  const beginFocus = useCallback(
    (mins = 25, title = "Focus block", opts?: { stay?: boolean; lockApp?: string | null }) => {
      const lockApp =
        opts && "lockApp" in opts
          ? opts.lockApp
          : summaryRef.current?.currentApp ?? null;
      if (!opts?.stay) setMode("focus");
      if (focus.isRunning) {
        if (!opts?.stay) setMode("focus");
        toast.showToast("Focus already running", `${Math.max(1, Math.round(focus.remainingSec / 60))}m left`);
        return;
      }
      if (breathEnabled() && !opts?.stay) {
        setBreathPending({ mins, title, lockApp });
        return;
      }
      focus.start(mins, title, lockApp);
      toast.showToast(
        "Focus started",
        lockApp ? `${mins}m on ${lockApp} — other pulls freeze` : `${mins}m · ${title}`,
      );
      void systemNotify(
        "Focus started",
        lockApp
          ? `${mins} minutes. Other browsers, chat, and entertainment are frozen while you stay on ${lockApp}.`
          : `${mins} minutes on the clock.`,
      );
    },
    [focus, toast],
  );

  const startFocus = useCallback(
    (title?: string) => {
      beginFocus(25, title ?? "Focus block");
    },
    [beginFocus],
  );
  const startFocusRef = useRef(startFocus);
  startFocusRef.current = startFocus;

  useEffect(() => {
    let unlistenReady: (() => void) | undefined;
    let unlistenAction: (() => void) | undefined;
    void onHardOverlayReady(() => {
      const active = hardNudgeRef.current;
      if (active?.kind === "hard") void showHardOverlay(active);
    }).then((fn) => {
      unlistenReady = fn;
    });
    void onHardOverlayAction((payload) => {
      const active = hardNudgeRef.current;
      const api = nudgesApiRef.current;
      const label = active?.label ?? "app";
      if (payload.action === "stay") {
        pushLedger({ kind: "nudge", label, response: "stayed" });
        api.dismiss();
        void revealMainWindow();
        return;
      }
      if (payload.action === "unlock") {
        api.dismiss();
        pushLedger({
          kind: "nudge",
          label,
          response: "unlocked",
          note: payload.reason,
        });
        return;
      }
      if (payload.action === "focus") {
        pushLedger({ kind: "nudge", label, response: "focused" });
        api.dismiss();
        void revealMainWindow();
        startFocusRef.current("Hard limit → focus");
      }
    }).then((fn) => {
      unlistenAction = fn;
    });
    return () => {
      unlistenReady?.();
      unlistenAction?.();
    };
  }, []);

  const focusTodayCount = useMemo(() => {
    const day = today.summary?.dateKey;
    if (!day) return 0;
    return focus.history.filter((s) => s.completed && s.startedAt.slice(0, 10) === day).length;
  }, [focus.history, today.summary?.dateKey]);

  const nextMove = useMemo(
    () =>
      buildNextMove({
        summary: today.summary,
        focusActive: focus.isRunning,
        focusPaused: focus.paused,
        remainingSec: focus.remainingSec,
        path: path.state,
        tasks: tasks.tasks,
        intentions: intentions.items,
        limits: limitsApi.limits,
        sessionMins: fgSession.sessionMins,
        focusTodayCount,
        schedule: schedule.prefs,
      }),
    [
      today.summary,
      focus.isRunning,
      focus.paused,
      focus.remainingSec,
      path.state,
      tasks.tasks,
      intentions.items,
      limitsApi.limits,
      fgSession.sessionMins,
      focusTodayCount,
      schedule.prefs,
    ],
  );

  const protecting =
    intentions.items.find((i) => !i.done)?.text ??
    tasks.tasks.find((t) => t.status !== "done")?.title ??
    null;

  const protectApp = useCallback(
    (label: string, stay = false) => {
      const key = inferLimitFromLabel(label);
      const result = limitsApi.add({
        ...key,
        mode: "soft",
        isPro: auth.isPro,
        sessionMins: 40,
      });
      if (!result.ok) {
        toast.showToast(
          "Free includes one limit",
          `You already have ${result.existingLabel}. Upgrade for more.`,
        );
        setSettingsTab("pro");
        go("settings");
        return;
      }
      toast.showToast("Soft limit set", `${key.label} · ${key.softDailyMins}m daily`);
      void systemNotify("Soft limit set", `${key.label} at ${key.softDailyMins} minutes.`);
      if (!stay) go("limits");
    },
    [auth.isPro, go, limitsApi, toast],
  );

  const runCoachAction = useCallback(
    (action: CoachAction, opts?: { navigate?: boolean }) => {
      const navigate = opts?.navigate ?? action.type !== "set_limit";
      if (action.type === "set_limit") {
        const key = inferLimitFromLabel(action.target || "app");
        const mins = Math.max(5, Number(action.mins) || key.softDailyMins);
        const result = limitsApi.add({
          ...key,
          softDailyMins: mins,
          mode: action.mode === "hard" ? "hard" : "soft",
          isPro: auth.isPro,
        });
        if (!result.ok) {
          toast.showToast(
            "Free includes one limit",
            `You already have ${result.existingLabel}. Upgrade for more.`,
          );
          setSettingsTab("pro");
          go("settings");
          return;
        }
        toast.showToast("Limit set", `${key.label} · ${mins}m ${action.mode === "hard" ? "hard" : "soft"}`);
        void systemNotify("Limit set", `${key.label} is now ${mins} minutes a day.`);
        if (navigate) go("limits");
        return;
      }
      if (action.type === "start_focus") {
        beginFocus(action.minutes ?? 25, "Coach focus", { stay: !navigate });
        return;
      }
      if (action.type === "start_break") {
        beginFocus(action.minutes ?? 5, "Reset", { stay: !navigate });
        return;
      }
      if (action.type === "create_task" && action.title) {
        tasks.add(action.title);
        go("desk");
        return;
      }
      if (action.type === "open_focus" || action.screen === "focus") {
        go("focus");
        return;
      }
      if (action.type === "open_attention" || action.screen === "attention" || action.screen === "limits") {
        go("limits");
        return;
      }
      if (action.type === "open_tasks" || action.screen === "tasks" || action.screen === "desk") {
        go("desk");
        return;
      }
      if (action.type === "open_chat") {
        go("coach");
      }
    },
    [auth.isPro, beginFocus, go, limitsApi, tasks, toast],
  );

  const runMove = useCallback(
    (move: NextMove, which: "primary" | "secondary") => {
      const goTo: NextGo | undefined = which === "primary" ? move.go : move.secondaryGo;
      if (!goTo) return;
      if (goTo === "focus" || goTo === "reset") {
        beginFocus(move.focusMins ?? (goTo === "reset" ? 15 : 25), move.focusTitle ?? "Focus block");
        return;
      }
      if (goTo === "limits") {
        if (which === "primary" && move.protectLabel) protectApp(move.protectLabel);
        else go("limits");
        return;
      }
      if (goTo === "desk") {
        go("desk");
        return;
      }
      if (goTo === "coach") {
        openCoach("What should I do next on this desk today?");
        return;
      }
      if (goTo === "brief") {
        void refreshBrief().then((next) => {
          if (next?.headline) toast.showToast("Note ready", next.headline);
          else toast.showToast("Note unavailable", "Try again in a moment.");
        });
        return;
      }
      if (goTo === "evening") {
        path.completeArc("evening");
        toast.showToast("Evening marked", "Work day closed — sleep silence is next when you’re ready.");
        return;
      }
      if (goTo === "sleep") {
        path.completeArc("sleep");
        go("limits");
        toast.showToast("Tonight protected", "Nudges stay quiet in your sleep window.");
      }
    },
    [beginFocus, go, openCoach, path, protectApp, refreshBrief, toast],
  );

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen<string>("nova://tray", (event) => {
      if (event.payload === "focus") beginFocus(25, "Tray focus");
      else setMode("now");
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [beginFocus]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setQuickMoment(true);
        return;
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        beginFocus(25, "Focus block");
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        setMode("desk");
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setMode("now");
      }
      if (e.key === "Escape") {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (quickMoment) {
          setQuickMoment(false);
          return;
        }
        if (recover) {
          setRecover(null);
          return;
        }
        if (breathPending) {
          const p = breathPending;
          setBreathPending(null);
          focus.start(p.mins, p.title, p.lockApp);
          return;
        }
        setMode("now");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [beginFocus, breathPending, focus, paletteOpen, quickMoment, recover]);

  const paletteActions: PaletteAction[] = [
    {
      id: "next",
      group: "Next",
      label: nextMove.primary,
      hint: nextMove.title,
      run: () => runMove(nextMove, "primary"),
    },
    { id: "now", group: "Go", label: "Open Watch", hint: "home", run: () => go("now") },
    {
      id: "protect",
      group: "Go",
      label: "Open Protect",
      hint: "focus + limits",
      run: () => go(focus.isRunning ? "focus" : "limits"),
    },
    { id: "focus", group: "Go", label: "Open Focus timer", run: () => go("focus") },
    { id: "limits", group: "Go", label: "Open Limits", run: () => go("limits") },
    { id: "desk", group: "Go", label: "Open Desk", run: () => go("desk") },
    { id: "coach", group: "Go", label: "Open Coach", run: () => go("coach") },
    { id: "you", group: "Go", label: "Open You", run: () => go("settings") },
    { id: "f15", group: "Focus", label: "Start 15m reset", run: () => beginFocus(15, "Reset") },
    { id: "f25", group: "Focus", label: "Start 25m sprint", hint: "Ctrl+Shift+F", run: () => beginFocus(25, "Sprint") },
    { id: "f50", group: "Focus", label: "Start 50m maker", run: () => beginFocus(50, "Maker") },
    { id: "moment", group: "Capture", label: "Quick moment", hint: "Ctrl+Shift+M", run: () => setQuickMoment(true) },
    { id: "brief", group: "Coach", label: "Refresh day brief", run: () => void refreshBrief() },
    {
      id: "devices",
      group: "Account",
      label: "Linked devices",
      run: () => {
        setSettingsTab("devices");
        go("settings");
      },
    },
    {
      id: "prioritize",
      group: "Coach",
      label: "Ask Nova to prioritize desk",
      run: () => openCoach("Help me prioritize what’s on my desk."),
    },
    {
      id: "report",
      group: "Go",
      label: "Weekly report",
      run: () => {
        setSettingsTab("report");
        go("settings");
      },
    },
    {
      id: "activity",
      group: "Go",
      label: "Activity loop",
      run: () => {
        setSettingsTab("activity");
        go("settings");
      },
    },
    ...(today.summary?.currentApp
      ? [
          {
            id: "limit-now",
            group: "Limits",
            label: `Soft-limit ${today.summary.currentApp}`,
            run: () => protectApp(today.summary!.currentApp!),
          } satisfies PaletteAction,
        ]
      : []),
  ];

  if (!auth.ready) {
    return <StatusPage kind="boot" layout="full" />;
  }

  if (!auth.configured) {
    return (
      <StatusPage
        kind="config"
        layout="full"
        extra={
          <p className="status-hint">
            Same account as Nova mobile. Desktop timelines stay on this PC unless you sync.
          </p>
        }
      />
    );
  }

  if (!auth.session) {
    return <AuthScreen />;
  }

  if (needsOnboarding) {
    return (
      <OnboardingFlow
        userId={auth.session.user.id}
        initialName={
          auth.profile?.full_name ??
          (auth.session.user.user_metadata?.full_name as string | undefined) ??
          null
        }
        onDone={async (result) => {
          schedule.hydrate(loadSchedulePrefs());
          if (result.intention) intentions.add(result.intention);
          if (result.limit) {
            limitsApi.add({
              ...result.limit,
              mode: "soft",
              isPro: auth.isPro,
              sessionMins: 40,
            });
          }
          await auth.refreshProfile();
          toast.showToast("Welcome in", "Your desk is ready.");
          if (result.startFocus) beginFocus(25, result.intention || "Focus block");
          else setMode("now");
        }}
      />
    );
  }

  const liveLabel = focus.isRunning
    ? focus.paused
      ? "Focus paused"
      : "Focus live"
    : today.summary?.currentApp
      ? today.summary.currentApp
      : "Listening";

  return (
    <div className="os-shell">
      <ToastHost toast={toast.toast} onDismiss={toast.dismissToast} />
      <CelebrationBurst celebration={celebration} onDone={() => setCelebration(null)} />

      {nudges.active?.kind === "soft" ? (
        <SoftNudgeOverlay
          nudge={nudges.active}
          onDismiss={() => {
            pushLedger({ kind: "nudge", label: nudges.active?.label ?? "app", response: "dismissed" });
            nudges.dismiss();
          }}
          onExtend={() => {
            pushLedger({ kind: "nudge", label: nudges.active?.label ?? "app", response: "extended" });
            nudges.snoozeFive();
          }}
          onFocus={() => {
            pushLedger({ kind: "nudge", label: nudges.active?.label ?? "app", response: "focused" });
            nudges.dismiss();
            startFocus("Protected from distraction");
          }}
          onOpenLimits={() => {
            nudges.dismiss();
            go("limits");
          }}
          onAskCoach={() => {
            const label = nudges.active?.label ?? "this app";
            pushLedger({ kind: "nudge", label, response: "coached" });
            nudges.dismiss();
            openCoach(`Talk me out of more time on ${label}.`);
          }}
        />
      ) : null}

      {recap ? (
        <FocusRecap
          session={recap}
          currentApp={today.summary?.currentApp ?? null}
          onSkip={() => {
            const s = recap;
            setRecap(null);
            finishFocusRewards(s);
          }}
          onSave={(note, pull) => {
            pushLedger({ kind: "recap", label: recap.title, note: `${pull} · ${note}` });
            if (note && note !== recap.title) intentions.add(`Recap: ${note}`);
            const s = recap;
            setRecap(null);
            finishFocusRewards(s, { note, pull });
            if (recapPullIsDistracting(pull)) setRecover({ pull, note });
          }}
        />
      ) : null}

      {recover ? (
        <RecoverCard
          pull={recover.pull}
          note={recover.note}
          onDismiss={() => {
            pushLedger({ kind: "recover", label: recover.pull, response: "dismissed" });
            setRecover(null);
          }}
          onFocus={() => {
            pushLedger({ kind: "recover", label: recover.pull, response: "focused" });
            setRecover(null);
            beginFocus(25, "Recover focus");
          }}
          onLimit={() => {
            pushLedger({ kind: "recover", label: recover.pull, response: "stayed" });
            protectApp(recover.pull);
            setRecover(null);
          }}
        />
      ) : null}

      {breathPending ? (
        <BreathGate
          onDone={() => {
            const p = breathPending;
            setBreathPending(null);
            focus.start(p.mins, p.title, p.lockApp);
          }}
          onSkip={() => {
            const p = breathPending;
            setBreathPending(null);
            focus.start(p.mins, p.title, p.lockApp);
          }}
        />
      ) : null}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
      />
      <QuickMoment
        open={quickMoment}
        onClose={() => setQuickMoment(false)}
        onSaved={(text) => {
          toast.showToast("Moment saved", text.slice(0, 80));
          notify("Moment saved", text.slice(0, 120), "system");
        }}
      />

      <header className="os-top">
        <button type="button" className="os-brand" onClick={() => go("now")}>
          Nova
        </button>
        <nav className="os-nav" aria-label="Primary">
          {NAV.map(({ id, label, hint }) => {
            const active = navActive(mode) === id;
            return (
              <button
                key={id}
                type="button"
                className={active ? "active" : ""}
                title={hint}
                aria-current={active ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (id === "protect") {
                    go(focus.isRunning ? "focus" : "limits");
                    return;
                  }
                  go(id === "now" ? "now" : id === "coach" ? "coach" : "settings");
                }}
              >
                {label}
              </button>
            );
          })}
        </nav>
        <div className="os-right">
          {!online ? <span className="os-offline">Offline · desk still works</span> : null}
          <NotificationBell
            items={notifs.items}
            unread={notifs.unread}
            onMarkRead={notifs.markRead}
            onMarkAll={notifs.markAllRead}
          />
          <button type="button" className="os-live" title="Jump to Watch" onClick={() => go("now")}>
            {liveLabel}
          </button>
        </div>
      </header>

      <div className="os-strip" role="status">
        <span>
          <strong>{nextMove.kicker}</strong>
          {" · "}
          {nextMove.title}
          {mode !== "now" ? ` · ${NAV.find((n) => n.id === navActive(mode))?.hint ?? ""}` : ""}
        </span>
        <div className="os-strip-actions">
          {focus.isRunning ? (
            <>
              <button type="button" className="linkish" onClick={() => go("focus")}>
                Open timer
              </button>
              <button type="button" className="linkish" onClick={() => focus.togglePause()}>
                {focus.paused ? "Resume" : "Pause"}
              </button>
              <button type="button" className="linkish" onClick={() => focus.stop(true)}>
                Complete
              </button>
            </>
          ) : (
            <>
              <button type="button" className="linkish" onClick={() => runMove(nextMove, "primary")}>
                {nextMove.primary}
              </button>
              <button type="button" className="linkish" onClick={() => setPaletteOpen(true)}>
                Ctrl+K
              </button>
            </>
          )}
        </div>
      </div>

      {!online ? (
        <div className="offline-banner" role="status">
          <strong>Offline</strong>
          <span>Focus, limits, and desk still work. Chat and sync wait.</span>
          <button type="button" className="linkish" onClick={() => beginFocus(25, "Offline focus")}>
            Start 25m anyway
          </button>
        </div>
      ) : null}

      <main className="os-main">
        <ErrorBoundary scope="view" onReset={() => go("now")}>
        <div hidden={mode !== "now"}>
          {today.error && !today.summary ? (
            <StatusPage
              kind="capture"
              layout="panel"
              detail={today.error}
              extra={<p className="status-hint">You can still run Focus and Desk without live totals.</p>}
              actions={[
                { label: "Retry listener", onClick: () => void today.refresh() },
                { label: "Open Focus anyway", kind: "quiet", onClick: () => go("focus") },
              ]}
            />
          ) : (
          <NowView
            summary={today.summary}
            brief={brief}
            name={auth.profile?.full_name ?? null}
            focusActive={focus.isRunning}
            focusPaused={focus.paused}
            remainingSec={focus.remainingSec}
            focusTodayCount={focusTodayCount}
            intentions={intentions.items}
            limits={limitsApi.limits}
            path={path.state}
            nextMove={nextMove}
            showHow={showHow}
            onDismissHow={() => {
              dismissHowItWorks();
              setShowHow(false);
            }}
            showTitlePrompt={
              showTitlePrompt &&
              !showHow &&
              Boolean(today.privacy) &&
              !today.privacy?.captureTitles &&
              ((today.summary?.byCategory.find((c) => c.categoryId === "browser")?.durationMs ?? 0) >=
                8 * 60_000 ||
                /chrome|msedge|edge|firefox|brave|opera|arc/i.test(today.summary?.currentApp ?? ""))
            }
            onEnableTitles={() => {
              dismissTitlePrompt();
              setShowTitlePrompt(false);
              void today.updatePrivacy("capture_titles", true).then(
                () => toast.showToast("Titles on", "YouTube vs Docs will show in Watch. Titles stay on this PC."),
                (err: unknown) =>
                  toast.showToast(
                    "Couldn’t enable titles",
                    err instanceof Error ? err.message : "Try Privacy settings.",
                  ),
              );
            }}
            onDismissTitlePrompt={() => {
              dismissTitlePrompt();
              setShowTitlePrompt(false);
            }}
            onNextPrimary={() => runMove(nextMove, "primary")}
            onNextSecondary={() => runMove(nextMove, "secondary")}
            onStartFocus={(title) => startFocus(title ?? protecting ?? undefined)}
            onOpenCoach={(prompt) => openCoach(prompt)}
            onOpenDesk={() => go("desk")}
            onOpenFocus={() => go("focus")}
            onOpenLimits={() => go("limits")}
            streaks={streaks}
            onAddIntention={intentions.add}
            onToggleIntention={intentions.toggle}
            onRefreshBrief={() => void refreshBrief()}
            briefBusy={briefBusy}
            onProtectDistractor={protectApp}
          />
          )}
        </div>

        <div hidden={mode !== "focus" && mode !== "limits"}>
          <ProtectView
            tab={mode === "limits" ? "limits" : "focus"}
            onTab={(tab) => go(tab)}
          >
            {mode === "limits" ? (
              <LimitsView
                limits={limitsApi.limits}
                summary={today.summary}
                isPro={auth.isPro}
                hours={schedule.prefs}
                onSaveHours={schedule.save}
                onNeedPro={() => {
                  setSettingsTab("pro");
                  go("settings");
                }}
                onAdd={(input) => {
                  const before = limitsApi.limits.filter((l) => l.enabled).length;
                  const result = limitsApi.add({
                    ...input,
                    isPro: auth.isPro,
                    sessionMins: 40,
                  });
                  if (!result.ok) return result;
                  if (before === 0) {
                    celebrate(
                      "limit",
                      "Limit set",
                      input.mode === "hard"
                        ? `${input.label} will pause when the hard lock hits.`
                        : `${input.label} now has a soft daily reminder.`,
                    );
                    void systemNotify("Limit set", `${input.label} soft limit is live.`);
                  }
                  return result;
                }}
                onUpdate={limitsApi.update}
                onRemove={limitsApi.remove}
              />
            ) : (
              <FocusView
                active={focus.active}
                remainingSec={focus.remainingSec}
                paused={focus.paused}
                history={focus.history}
                streakDays={streaks.focusStreakDays}
                currentApp={today.summary?.currentApp ?? null}
                protecting={protecting}
                onStart={(mins, title, lockApp) =>
                  beginFocus(mins, title ?? protecting ?? "Focus block", { lockApp })
                }
                apps={today.summary?.byApp.map((a) => a.displayName) ?? []}
                onStop={focus.stop}
                onTogglePause={focus.togglePause}
                onAddMinutes={focus.addMinutes}
                onRename={focus.rename}
              />
            )}
          </ProtectView>
        </div>

        <div hidden={mode !== "desk"}>
          <div className="desk-with-moments">
            <DeskView
              tasks={tasks.tasks}
              intentions={intentions.items}
              onAddTask={tasks.add}
              onSetTaskStatus={tasks.setStatus}
              onRemoveTask={tasks.remove}
              onAddIntention={intentions.add}
              onToggleIntention={intentions.toggle}
              onRemoveIntention={intentions.remove}
              onStartFocus={(title) => startFocus(title ?? protecting ?? undefined)}
              onAskCoach={openCoach}
              nextHint={nextMove.title}
              onDoNext={() => runMove(nextMove, "primary")}
              nextLabel={nextMove.primary}
            />
            <MomentsPanel
              onSaved={(text) => {
                toast.showToast("Moment saved", text.slice(0, 80));
                notify("Moment saved", text.slice(0, 120), "system");
              }}
            />
          </div>
        </div>

        <div hidden={mode !== "coach"}>
          {!online ? (
            <StatusPage
              kind="offline"
              layout="panel"
              extra={<p className="status-hint">Focus still works without the cloud.</p>}
              actions={[
                { label: "Start 25m focus", onClick: () => beginFocus(25, "Offline focus") },
                { label: "Back to Watch", kind: "quiet", onClick: () => go("now") },
              ]}
            />
          ) : (
          <ChatView
            summary={today.summary}
            tasks={tasks.tasks}
            focusHistory={focus.history}
            activeFocus={focus.isRunning}
            personality={auth.profile?.ai_personality}
            isPro={auth.isPro}
            limits={limitsApi.limits}
            occupation={auth.profile?.occupation}
            workStartTime={schedule.prefs.workStartTime}
            workEndTime={schedule.prefs.workEndTime}
            sessionMins={fgSession.sessionMins}
            week={today.week}
            seedPrompt={coachSeed}
            onSeedConsumed={() => setCoachSeed(null)}
            onAction={runCoachAction}
          />
          )}
        </div>

        <div hidden={mode !== "settings"}>
          <div className="settings-wrap page-enter">
            <header className="mode-head compact">
              <div>
                <p className="mode-kicker">You</p>
                <h1>How Nova behaves here</h1>
                <p className="mode-sub">Watch · Protect · Coach — voice and privacy on this PC.</p>
              </div>
            </header>
            <div className="settings-tabs wrap">
              {(
                [
                  ["privacy", "Privacy"],
                  ["account", "Account"],
                  ["devices", "Devices"],
                  ["report", "Report"],
                  ["buddy", "Buddy"],
                  ["pro", "Pro"],
                  ["personalize", "Voice"],
                  ["activity", "Activity"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={settingsTab === id ? "active" : ""}
                  onClick={() => setSettingsTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {settingsTab === "privacy" ? (
              <PrivacyView
                privacy={today.privacy}
                onUpdate={today.updatePrivacy}
                onNotify={(title, body) => {
                  notify(title, body, "sync");
                  toast.showToast(title, body);
                }}
                onOpenDevices={() => setSettingsTab("devices")}
              />
            ) : null}

            {settingsTab === "account" ? (
              <AccountView
                name={auth.profile?.full_name ?? null}
                email={auth.session.user.email ?? ""}
                isPro={auth.isPro}
                personality={auth.profile?.ai_personality}
                onOpenDevices={() => setSettingsTab("devices")}
                onSignOut={() => void auth.signOut()}
                onOpenVoice={() => setSettingsTab("personalize")}
                onOpenPro={() => setSettingsTab("pro")}
              />
            ) : null}

            {settingsTab === "devices" ? (
              <DevicesView
                userId={auth.session.user.id}
                isPro={auth.isPro}
                localSummary={today.summary}
                localWeek={today.week}
                linkOn={Boolean(today.privacy?.categorySync)}
                onToggleLink={async (next) => {
                  await today.updatePrivacy("category_sync", next);
                }}
                onNeedPro={() => setSettingsTab("pro")}
              />
            ) : null}

            {settingsTab === "report" ? (
              <ReportView
                week={today.week}
                focusHistory={focus.history}
                isPro={auth.isPro}
                onOpenPaywall={() => setSettingsTab("pro")}
                onCommit={(text) => {
                  intentions.add(text);
                  toast.showToast("Commitment saved", "Added to intentions.");
                  go("desk");
                }}
              />
            ) : null}

            {settingsTab === "buddy" ? <BuddyView userId={auth.session.user.id} /> : null}

            {settingsTab === "pro" ? (
              <PaywallView
                isPro={auth.isPro}
                userId={auth.session.user.id}
                onBack={() => setSettingsTab("account")}
                onRefreshPro={() => auth.refreshProfile()}
                onUnlocked={() => {
                  celebrate(
                    "path",
                    "You’re on Pro",
                    "Hard limits and extra reminders are unlocked on this PC.",
                  );
                  toast.showToast("You’re on Pro", "Hard limits are unlocked on this desk.");
                  void systemNotify("You’re on Pro", "Hard limits are unlocked on this PC.");
                }}
              />
            ) : null}

            {settingsTab === "activity" ? <ActivityView /> : null}

            {settingsTab === "personalize" ? (
              <PersonalizeView
                value={personalityDraft}
                savedValue={auth.profile?.ai_personality}
                name={auth.profile?.full_name ?? null}
                onChange={setPersonalityDraft}
                onTryCoach={() =>
                  openCoach("Talk to me in this voice. What should I protect next?")
                }
                onSave={async () => {
                  if (!supabase || !auth.session) return;
                  const { error } = await supabase
                    .from("profiles")
                    .update({ ai_personality: personalityDraft })
                    .eq("id", auth.session.user.id);
                  if (error) {
                    toast.showToast("Couldn’t save", error.message);
                    return;
                  }
                  await auth.refreshProfile();
                  toast.showToast("Voice saved", `${voiceLabel(personalityDraft)} coach is on.`);
                }}
              />
            ) : null}
          </div>
        </div>
        </ErrorBoundary>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Shell />
    </ErrorBoundary>
  );
}
