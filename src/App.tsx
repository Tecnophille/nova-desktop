import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AuthScreen } from "./features/auth/AuthScreen";
import { BuddyView } from "./features/buddy/BuddyView";
import { ChatView } from "./features/chat/ChatView";
import { MomentsPanel } from "./features/moments/MomentsPanel";
import { DeskView } from "./features/desk/DeskView";
import { FocusView } from "./features/focus/FocusView";
import { NowView } from "./features/home/NowView";
import { LimitsView } from "./features/limits/LimitsView";
import { CelebrationBurst, type Celebration } from "./features/delight/CelebrationBurst";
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
import { formatDuration } from "./lib/native";
import { allQuestsDone } from "./lib/path";
import {
  getStreaks,
  playSoftChime,
  recordFocusComplete,
  recordPathComplete,
  type StreakState,
} from "./lib/streaks";
import { DAILY_TIPS, markDailyTipShown, shouldShowDailyTip, soundEnabled } from "./lib/prefs";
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

const NAV: Array<{ id: Mode; label: string }> = [
  { id: "now", label: "Now" },
  { id: "focus", label: "Focus" },
  { id: "limits", label: "Limits" },
  { id: "desk", label: "Desk" },
  { id: "coach", label: "Coach" },
  { id: "settings", label: "You" },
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
    "privacy" | "account" | "report" | "buddy" | "pro" | "personalize"
  >("privacy");
  const [personalityDraft, setPersonalityDraft] = useState("calm");
  const [online, setOnline] = useState(navigator.onLine);
  const [coachSeed, setCoachSeed] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [streaks, setStreaks] = useState<StreakState>(() => getStreaks());
  const briefFailNoted = useRef(false);
  const pathCelebrated = useRef(false);

  const celebrate = useCallback((kind: Celebration["kind"], title: string, body: string) => {
    if (soundEnabled()) playSoftChime();
    setCelebration({ id: crypto.randomUUID(), kind, title, body });
  }, []);

  const onFocusCompleted = useCallback(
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

  // Tray menu → navigate / start focus
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen<string>("nova://tray", (event) => {
      if (event.payload === "focus") {
        setMode("focus");
        if (!focus.isRunning) focus.start(25, "Tray focus");
      } else {
        setMode("now");
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [focus]);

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
      setPersonalityDraft(auth.profile.ai_personality);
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
    function onKey(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setMode("focus");
        if (!focus.isRunning) focus.start(25);
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        setMode("desk");
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setMode("now");
      }
      if (e.key === "Escape") setMode("now");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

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

  const startFocus = useCallback(
    (title?: string) => {
      setMode("focus");
      if (!focus.isRunning) focus.start(25, title ?? "Focus block");
    },
    [focus],
  );

  async function syncNow() {
    const result = await syncCategoryAggregates();
    toast.showToast(result.ok ? "Synced" : "Sync skipped", result.message);
    notify(result.ok ? "Synced to Nova cloud" : "Sync didn’t finish", result.message, "sync");
  }

  if (!auth.ready) {
    return (
      <div className="boot">
        <div className="mark-word">Nova</div>
        <p>Starting…</p>
      </div>
    );
  }

  if (!auth.configured) {
    return (
      <div className="boot">
        <div className="mark-word">Nova</div>
        <p>Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env, then restart.</p>
      </div>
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

  const stripDetail = focus.isRunning
    ? `${Math.floor(focus.remainingSec / 60)}m left`
    : today.summary
      ? `${formatDuration(today.summary.totalMs)} today · ${tasks.tasks.filter((t) => t.status !== "done").length} open tasks`
      : "Waiting for first capture";

  return (
    <div className="os-shell">
      <ToastHost toast={toast.toast} onDismiss={toast.dismissToast} />
      <CelebrationBurst celebration={celebration} onDone={() => setCelebration(null)} />

      {nudges.active?.kind === "soft" ? (
        <SoftNudgeOverlay
          nudge={nudges.active}
          onDismiss={nudges.dismiss}
          onExtend={nudges.snoozeFive}
          onFocus={() => {
            nudges.dismiss();
            startFocus("Protected from distraction");
          }}
          onOpenLimits={() => {
            nudges.dismiss();
            go("limits");
          }}
          onAskCoach={() => {
            const label = nudges.active?.label ?? "this app";
            nudges.dismiss();
            openCoach(`Talk me out of more time on ${label}.`);
          }}
        />
      ) : null}

      {nudges.active?.kind === "hard" ? (
        <HardNudgeOverlay
          nudge={nudges.active}
          onStayAway={nudges.dismiss}
          onUnlock={(reason) => Boolean(nudges.hardUnlock(reason))}
          onFocus={() => {
            nudges.dismiss();
            startFocus("Hard boundary → focus");
          }}
        />
      ) : null}

      <header className="os-top">
        <button type="button" className="os-brand" onClick={() => go("now")}>
          Nova
        </button>
        <nav className="os-nav" aria-label="Primary">
          {NAV.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={mode === id ? "active" : ""}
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
          {!online ? <span className="os-offline">Offline</span> : null}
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
          <strong>{mode === "now" ? "At a glance" : NAV.find((n) => n.id === mode)?.label}</strong>
          {" · "}
          {stripDetail}
        </span>
        <div className="os-strip-actions">
          <button type="button" className="linkish" onClick={() => void syncNow()}>
            Sync today
          </button>
          <button type="button" className="linkish" onClick={() => void refreshBrief()}>
            Refresh brief
          </button>
        </div>
      </div>

      <main className="os-main">
        <div hidden={mode !== "now"}>
          <NowView
            summary={today.summary}
            week={today.week}
            brief={brief}
            name={auth.profile?.full_name ?? null}
            focusActive={focus.isRunning}
            focusPaused={focus.paused}
            remainingSec={focus.remainingSec}
            focusTodayCount={
              focus.history.filter((s) => {
                const day = today.summary?.dateKey;
                if (!day) return false;
                return s.completed && s.startedAt.slice(0, 10) === day;
              }).length
            }
            intentions={intentions.items}
            tasks={tasks.tasks}
            limits={limitsApi.limits}
            path={path.state}
            onCompleteQuest={path.completeQuest}
            onCompleteEvening={() => path.completeArc("evening")}
            onCompleteSleep={() => path.completeArc("sleep")}
            onStartFocus={() => startFocus()}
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
          />
        </div>

        <div hidden={mode !== "focus"}>
          <FocusView
            active={focus.active}
            remainingSec={focus.remainingSec}
            paused={focus.paused}
            history={focus.history}
            streakDays={streaks.focusStreakDays}
            onStart={focus.start}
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
              onStartFocus={startFocus}
              onAskCoach={openCoach}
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
        </div>

        <div hidden={mode !== "settings"}>
          <div className="settings-wrap">
            <header className="mode-head compact">
              <div>
                <p className="mode-kicker">You</p>
                <h1>Control center</h1>
                <p className="mode-sub">
                  Privacy, weekly report, buddy, Pro, and coach personality — mobile parity plus desktop extras.
                </p>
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
                  ["personalize", "Personalize"],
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
              <div className="account-plain">
                <h2>{auth.profile?.full_name ?? "Nova member"}</h2>
                <p>{auth.session.user.email}</p>
                <p className="muted">
                  {auth.isPro ? "Pro" : "Free"} · Windows companion · same account as mobile
                </p>
                <p className="muted">
                  Shortcuts: Ctrl+Shift+F focus · Ctrl+Shift+D desk · Ctrl+Shift+N now · Esc
                </p>
                <div className="account-actions">
                  <button type="button" className="btn btn-quiet" onClick={() => void syncNow()}>
                    Sync today now
                  </button>
                  <button type="button" className="btn btn-quiet" onClick={() => void auth.signOut()}>
                    Sign out
                  </button>
                </div>
              </div>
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

            {settingsTab === "personalize" ? (
              <div className="account-plain">
                <h2>Coach personality</h2>
                <p className="muted">Matches mobile personalize — saved to your Nova profile.</p>
                <select
                  value={personalityDraft}
                  onChange={(e) => setPersonalityDraft(e.target.value)}
                  style={{ maxWidth: 280, marginTop: 8 }}
                >
                  <option value="calm">Calm coach</option>
                  <option value="direct">Direct</option>
                  <option value="warm">Warm</option>
                  <option value="challenger">Challenger</option>
                </select>
                <div className="account-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void (async () => {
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
                        toast.showToast("Saved", "Coach personality updated.");
                      })();
                    }}
                  >
                    Save personality
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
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
