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
import { PersonalizeView } from "./features/you/PersonalizeView";
import { HardNudgeOverlay, SoftNudgeOverlay } from "./features/nudges/NudgeOverlays";
import { NotificationBell } from "./features/notifications/NotificationBell";
import { ToastHost, useToastBridge } from "./features/notifications/ToastHost";
import { OnboardingFlow } from "./features/onboarding/OnboardingFlow";
import { PaywallView } from "./features/paywall/PaywallView";
import { PrivacyView } from "./features/privacy/PrivacyView";
import { ReportView } from "./features/report/ReportView";
import { useAuth } from "./hooks/useAuth";
import { useFocus } from "./hooks/useFocus";
import { useForegroundSession } from "./hooks/useForegroundSession";
import { useIntentions } from "./hooks/useIntentions";
import { useLimits } from "./hooks/useLimits";
import { useNudgeEngine } from "./hooks/useNudgeEngine";
import { useNotifications } from "./hooks/useNotifications";
import { useTasks } from "./hooks/useTasks";
import { useToday } from "./hooks/useToday";
import { useTodayPath } from "./hooks/useTodayPath";
import { sendFocusStreakEmail } from "./lib/email";
import { fetchDayBrief, type DayBrief } from "./lib/edge";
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
  howItWorksDismissed,
  markDailyTipShown,
  shouldShowDailyTip,
  soundEnabled,
} from "./lib/prefs";
import { supabase } from "./lib/supabase";
import type { FocusSession } from "./lib/storage";
import { syncCategoryAggregates } from "./lib/sync";
import { systemNotify } from "./lib/systemNotify";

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

const NAV: Array<{ id: Mode; label: string; hint: string }> = [
  { id: "now", label: "Now", hint: "What’s happening" },
  { id: "focus", label: "Focus", hint: "Protected time" },
  { id: "limits", label: "Limits", hint: "Gentle reminders" },
  { id: "desk", label: "Desk", hint: "Tasks & intentions" },
  { id: "coach", label: "Coach", hint: "Ask Nova" },
  { id: "settings", label: "You", hint: "Account & privacy" },
];

function Shell() {
  const auth = useAuth();
  const today = useToday();
  const tasks = useTasks();
  const intentions = useIntentions();
  const limitsApi = useLimits();
  const path = useTodayPath();
  const notifs = useNotifications();
  const toast = useToastBridge();
  const notify = notifs.notify;
  const [mode, setMode] = useState<Mode>("now");
  const [brief, setBrief] = useState<DayBrief | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    "privacy" | "account" | "report" | "buddy" | "pro" | "personalize" | "activity"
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
  const [breathPending, setBreathPending] = useState<{ mins: number; title: string } | null>(null);
  const [showHow, setShowHow] = useState(() => !howItWorksDismissed());
  const briefFailNoted = useRef(false);
  const pathCelebrated = useRef(false);

  const celebrate = useCallback((kind: Celebration["kind"], title: string, body: string) => {
    if (soundEnabled()) playSoftChime();
    setCelebration({ id: crypto.randomUUID(), kind, title, body });
  }, []);

  const finishFocusRewards = useCallback(
    (session: FocusSession) => {
      path.completeQuest("focus");
      const nextStreak = recordFocusComplete(session.durationMin);
      setStreaks(nextStreak);
      notify(
        "Focus complete",
        `${session.durationMin}m protected — ${session.title}`,
        "focus",
      );
      toast.showToast("Focus complete", `${session.durationMin} minutes locked in.`);
      void systemNotify(
        "Focus complete",
        `${session.durationMin}m protected · ${nextStreak.focusStreakDays}d focus streak`,
      );
      celebrate(
        "focus",
        `${session.durationMin} minutes protected`,
        nextStreak.focusStreakDays > 1
          ? `Focus streak: ${nextStreak.focusStreakDays} days. Keep the arc going.`
          : "One clean boundary. That’s how Attention OS compounds.",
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
      void systemNotify(title, body);
    },
    [notify, toast],
  );

  const nudges = useNudgeEngine({
    limits: limitsApi.limits,
    summary: today.summary,
    focusActive: focus.isRunning,
    sessionMins: fgSession.sessionMins,
    onNotify: onNudgeNotify,
  });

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
              : "Brief · limit · focus. That’s the Attention OS loop.",
          );
          void systemNotify("Path complete", "Brief, boundary, and focus — locked for today.");
        }
      }
      pathCelebrated.current = true;
    }
    if (!done) pathCelebrated.current = false;
  }, [path.state, celebrate]);

  // Once-a-day system tip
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

  const refreshBrief = useCallback(async () => {
    if (!auth.session || needsOnboarding) return;
    setBriefBusy(true);
    const hour = new Date().getHours();
    try {
      const next = await fetchDayBrief({
        summary: summaryRef.current,
        tasks: tasksRef.current,
        focusHistory: focusHistoryRef.current,
        activeFocus: focusRunningRef.current,
        personality: auth.profile?.ai_personality,
        isPro: auth.isPro,
        mode: hour >= 17 ? "evening" : "day",
        limits: limitsRef.current,
      });
      setBrief(next);
      briefFailNoted.current = false;
    } catch {
      if (!briefFailNoted.current) {
        briefFailNoted.current = true;
        notify("Brief unavailable", "Couldn’t reach Nova cloud — try Refresh later.", "coach");
      }
    } finally {
      setBriefBusy(false);
    }
  }, [
    auth.isPro,
    auth.profile?.ai_personality,
    auth.session,
    needsOnboarding,
    notify,
  ]);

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
    (mins = 25, title = "Focus block") => {
      setMode("focus");
      if (focus.isRunning) return;
      if (breathEnabled()) {
        setBreathPending({ mins, title });
        return;
      }
      focus.start(mins, title);
    },
    [focus],
  );

  const startFocus = useCallback(
    (title?: string) => {
      beginFocus(25, title ?? "Focus block");
    },
    [beginFocus],
  );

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
    ],
  );

  const protecting =
    intentions.items.find((i) => !i.done)?.text ??
    tasks.tasks.find((t) => t.status !== "done")?.title ??
    null;

  const protectApp = useCallback(
    (label: string) => {
      const key = inferLimitFromLabel(label);
      limitsApi.add({
        ...key,
        mode: "soft",
        isPro: auth.isPro,
        sessionMins: 40,
      });
      toast.showToast("Soft limit set", `${key.label} · ${key.softDailyMins}m daily`);
      void systemNotify("Soft limit set", `${key.label} at ${key.softDailyMins} minutes.`);
      go("limits");
    },
    [auth.isPro, go, limitsApi, toast],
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
        void refreshBrief();
        path.completeQuest("brief");
        toast.showToast("Note requested", "Today’s note is refreshing.");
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
          focus.start(p.mins, p.title);
          return;
        }
        setMode("now");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [beginFocus, breathPending, focus, paletteOpen, quickMoment, recover]);

  async function syncNow() {
    const result = await syncCategoryAggregates();
    toast.showToast(result.ok ? "Synced" : "Sync skipped", result.message);
    notify(result.ok ? "Synced to Nova cloud" : "Sync didn’t finish", result.message, "sync");
  }

  const paletteActions: PaletteAction[] = [
    {
      id: "next",
      group: "Next",
      label: nextMove.primary,
      hint: nextMove.title,
      run: () => runMove(nextMove, "primary"),
    },
    { id: "now", group: "Go", label: "Open Now", hint: "home", run: () => go("now") },
    { id: "focus", group: "Go", label: "Open Focus", run: () => go("focus") },
    { id: "limits", group: "Go", label: "Open Limits", run: () => go("limits") },
    { id: "desk", group: "Go", label: "Open Desk", run: () => go("desk") },
    { id: "coach", group: "Go", label: "Open Coach", run: () => go("coach") },
    { id: "you", group: "Go", label: "Open You", run: () => go("settings") },
    { id: "f15", group: "Focus", label: "Start 15m reset", run: () => beginFocus(15, "Reset") },
    { id: "f25", group: "Focus", label: "Start 25m sprint", hint: "Ctrl+Shift+F", run: () => beginFocus(25, "Sprint") },
    { id: "f50", group: "Focus", label: "Start 50m maker", run: () => beginFocus(50, "Maker") },
    { id: "moment", group: "Capture", label: "Quick moment", hint: "Ctrl+Shift+M", run: () => setQuickMoment(true) },
    { id: "brief", group: "Coach", label: "Refresh day brief", run: () => void refreshBrief() },
    { id: "sync", group: "Account", label: "Sync today to cloud", run: () => void syncNow() },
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
        onDone={async () => {
          await auth.refreshProfile();
          setMode("now");
          toast.showToast("Welcome in", "Your desk is ready.");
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

      {nudges.active?.kind === "hard" ? (
        <HardNudgeOverlay
          nudge={nudges.active}
          onStayAway={() => {
            pushLedger({ kind: "nudge", label: nudges.active?.label ?? "app", response: "stayed" });
            nudges.dismiss();
          }}
          onUnlock={(reason) => {
            const ok = Boolean(nudges.hardUnlock(reason));
            if (ok) {
              pushLedger({
                kind: "nudge",
                label: nudges.active?.label ?? "app",
                response: "unlocked",
                note: reason,
              });
            }
            return ok;
          }}
          onFocus={() => {
            pushLedger({ kind: "nudge", label: nudges.active?.label ?? "app", response: "focused" });
            nudges.dismiss();
            startFocus("Hard boundary → focus");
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
            finishFocusRewards(s);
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
            focus.start(p.mins, p.title);
          }}
          onSkip={() => {
            const p = breathPending;
            setBreathPending(null);
            focus.start(p.mins, p.title);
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
          {NAV.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              className={mode === id ? "active" : ""}
              title={hint}
              aria-current={mode === id ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                go(id);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="os-right">
          {!online ? <span className="os-offline">Offline · desk still works</span> : null}
          <NotificationBell
            items={notifs.items}
            unread={notifs.unread}
            onMarkRead={notifs.markRead}
            onMarkAll={notifs.markAllRead}
          />
          <button type="button" className="os-live" title="Jump to Now" onClick={() => go("now")}>
            {liveLabel}
          </button>
        </div>
      </header>

      <div className="os-strip" role="status">
        <span>
          <strong>{nextMove.kicker}</strong>
          {" · "}
          {nextMove.title}
          {mode !== "now" ? ` · ${NAV.find((n) => n.id === mode)?.hint ?? ""}` : ""}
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
            week={today.week}
            brief={brief}
            name={auth.profile?.full_name ?? null}
            focusActive={focus.isRunning}
            focusPaused={focus.paused}
            remainingSec={focus.remainingSec}
            focusTodayCount={focusTodayCount}
            intentions={intentions.items}
            tasks={tasks.tasks}
            limits={limitsApi.limits}
            path={path.state}
            nextMove={nextMove}
            showHow={showHow}
            onDismissHow={() => {
              dismissHowItWorks();
              setShowHow(false);
            }}
            onNextPrimary={() => runMove(nextMove, "primary")}
            onNextSecondary={() => runMove(nextMove, "secondary")}
            onCompleteQuest={path.completeQuest}
            onCompleteEvening={() => path.completeArc("evening")}
            onCompleteSleep={() => path.completeArc("sleep")}
            onStartFocus={() => startFocus(protecting ?? undefined)}
            onOpenCoach={() => openCoach()}
            onOpenDesk={() => go("desk")}
            onOpenFocus={() => go("focus")}
            onOpenLimits={() => go("limits")}
            onOpenReport={() => {
              setSettingsTab("report");
              go("settings");
            }}
            streaks={streaks}
            onAddIntention={intentions.add}
            onToggleIntention={intentions.toggle}
            onRefreshBrief={() => void refreshBrief()}
            briefBusy={briefBusy}
            sessionMins={fgSession.sessionMins}
            onProtectDistractor={protectApp}
          />
          )}
        </div>

        <div hidden={mode !== "focus"}>
          <FocusView
            active={focus.active}
            remainingSec={focus.remainingSec}
            paused={focus.paused}
            history={focus.history}
            streakDays={streaks.focusStreakDays}
            currentApp={today.summary?.currentApp ?? null}
            protecting={protecting}
            onStart={(mins, title) => beginFocus(mins, title ?? protecting ?? "Focus block")}
            onStop={focus.stop}
            onTogglePause={focus.togglePause}
            onAddMinutes={focus.addMinutes}
            onRename={focus.rename}
          />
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

        <div hidden={mode !== "limits"}>
          <LimitsView
            limits={limitsApi.limits}
            summary={today.summary}
            isPro={auth.isPro}
            onAdd={(input) => {
              const before = limitsApi.limits.length;
              limitsApi.add({
                ...input,
                isPro: auth.isPro,
                sessionMins: 40,
              });
              if (before === 0) {
                celebrate(
                  "limit",
                  "Boundary set",
                  `${input.label} now has a soft daily. Soft nudges never block alone.`,
                );
                void systemNotify("Limit set", `${input.label} soft boundary is live.`);
              }
            }}
            onUpdate={limitsApi.update}
            onRemove={limitsApi.remove}
          />
        </div>

        <div hidden={mode !== "coach"}>
          {!online ? (
            <StatusPage
              kind="offline"
              layout="panel"
              extra={<p className="status-hint">Focus still works without the cloud.</p>}
              actions={[
                { label: "Start 25m focus", onClick: () => beginFocus(25, "Offline focus") },
                { label: "Back to Now", kind: "quiet", onClick: () => go("now") },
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
            seedPrompt={coachSeed}
            onSeedConsumed={() => setCoachSeed(null)}
          />
          )}
        </div>

        <div hidden={mode !== "settings"}>
          <div className="settings-wrap page-enter">
            <header className="mode-head compact">
              <div>
                <p className="mode-kicker">You</p>
                <h1>How Nova behaves here</h1>
                <p className="mode-sub">Voice, privacy, plan, and the loop — all on this PC.</p>
              </div>
            </header>
            <div className="settings-tabs wrap">
              {(
                [
                  ["privacy", "Privacy"],
                  ["account", "Account"],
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
              />
            ) : null}

            {settingsTab === "account" ? (
              <AccountView
                name={auth.profile?.full_name ?? null}
                email={auth.session.user.email ?? ""}
                isPro={auth.isPro}
                personality={auth.profile?.ai_personality}
                onSync={() => void syncNow()}
                onSignOut={() => void auth.signOut()}
                onOpenVoice={() => setSettingsTab("personalize")}
                onOpenPro={() => setSettingsTab("pro")}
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
              <PaywallView isPro={auth.isPro} onBack={() => setSettingsTab("account")} />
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
