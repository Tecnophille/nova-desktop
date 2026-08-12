import { useMemo, useState, type FormEvent } from "react";
import {
  afterHoursMs,
  buildInsights,
  energySignal,
} from "../../lib/insights";
import { formatDuration, type TodaySummary, type WeekDay } from "../../lib/native";
import type { DayBrief } from "../../lib/edge";
import {
  TODAY_QUESTS,
  allQuestsDone,
  nextIncompleteQuest,
  questsDoneCount,
  type TodayQuestState,
} from "../../lib/path";
import type { AppLimit, Intention, Task } from "../../lib/storage";

function deepShare(summary: TodaySummary | null): number {
  if (!summary || summary.totalMs <= 0) return 0;
  const deep = summary.byCategory.find((c) => c.categoryId === "deep_work")?.durationMs ?? 0;
  return Math.round((deep / summary.totalMs) * 100);
}

function statusStory(opts: {
  focusActive: boolean;
  paused: boolean;
  remainingSec: number;
  summary: TodaySummary | null;
  openTasks: number;
}): { title: string; detail: string } {
  if (opts.focusActive) {
    const m = Math.floor(opts.remainingSec / 60);
    const s = String(opts.remainingSec % 60).padStart(2, "0");
    return {
      title: opts.paused ? "Focus paused" : "Focus is live",
      detail: `${m}m ${s}s left · Nova still samples this PC in the background`,
    };
  }
  if (opts.summary?.currentApp) {
    return {
      title: `Now on ${opts.summary.currentApp}`,
      detail:
        opts.summary.totalMs > 0
          ? `${formatDuration(opts.summary.totalMs)} tracked today · ${opts.openTasks} open tasks`
          : "Foreground capture is live — totals will fill in as you work",
    };
  }
  return {
    title: "Listening on this PC",
    detail: "Switch apps normally. Nova records what is in the foreground.",
  };
}

export function NowView({
  summary,
  week,
  brief,
  name,
  focusActive,
  focusPaused,
  remainingSec,
  focusTodayCount,
  intentions,
  tasks,
  limits,
  path,
  onCompleteQuest,
  onCompleteEvening,
  onCompleteSleep,
  onStartFocus,
  onOpenCoach,
  onOpenDesk,
  onOpenFocus,
  onOpenLimits,
  onOpenReport,
  onAddIntention,
  onToggleIntention,
  onRefreshBrief,
  briefBusy,
  streaks,
}: {
  summary: TodaySummary | null;
  week: WeekDay[];
  brief: DayBrief | null;
  name: string | null;
  focusActive: boolean;
  focusPaused: boolean;
  remainingSec: number;
  focusTodayCount: number;
  intentions: Intention[];
  tasks: Task[];
  limits: AppLimit[];
  path: TodayQuestState;
  onCompleteQuest: (id: "brief" | "boundary" | "focus") => void;
  onCompleteEvening: () => void;
  onCompleteSleep: () => void;
  onStartFocus: () => void;
  onOpenCoach: () => void;
  onOpenDesk: () => void;
  onOpenFocus: () => void;
  onOpenLimits: () => void;
  onOpenReport: () => void;
  onAddIntention: (text: string) => void;
  onToggleIntention: (id: string) => void;
  onRefreshBrief: () => void;
  briefBusy: boolean;
  streaks: { focusStreakDays: number; pathStreakDays: number; totalFocusMins: number };
}) {
  const [draft, setDraft] = useState("");
  const hasSignal = Boolean(summary && summary.totalMs > 0);
  const firstName = (name ?? "").trim().split(/\s+/)[0] || null;
  const deep = deepShare(summary);
  const maxWeek = Math.max(1, ...week.map((d) => d.totalMs));
  const openTasks = tasks.filter((t) => t.status !== "done").length;
  const story = statusStory({
    focusActive,
    paused: focusPaused,
    remainingSec,
    summary,
    openTasks,
  });
  const insights = useMemo(() => buildInsights(summary, limits), [summary, limits]);
  const energy = useMemo(() => energySignal(summary), [summary]);
  const afterMs = useMemo(() => afterHoursMs(summary), [summary]);
  const nextQuest = nextIncompleteQuest(path);
  const doneCount = questsDoneCount(path);

  const headline =
    brief?.headline ??
    (focusActive
      ? "Stay with this block."
      : hasSignal
        ? "Protect the next stretch."
        : firstName
          ? `${firstName}, your desk is live.`
          : "Your desk is live.");

  function submitIntention(e: FormEvent) {
    e.preventDefault();
    onAddIntention(draft);
    setDraft("");
  }

  const openIntentions = intentions.filter((i) => !i.done).slice(0, 4);
  const hour = new Date().getHours();

  return (
    <div className="now-frame">
      <section className="now">
        <p className="now-kicker">Attention OS · Desktop</p>

        <div className="day-arc" aria-label="Day arc">
          {(
            [
              ["brief", path.briefDone, "Brief"],
              ["boundary", path.boundaryDone, "Limit"],
              ["focus", path.focusDone, "Focus"],
              ["evening", path.eveningDone, "Evening"],
              ["sleep", path.sleepDone, "Sleep"],
            ] as const
          ).map(([id, done, label]) => (
            <button
              key={id}
              type="button"
              className={`day-arc-step ${done ? "done" : ""}`}
              onClick={() => {
                if (id === "brief") onCompleteQuest("brief");
                else if (id === "boundary") onOpenLimits();
                else if (id === "focus") onOpenFocus();
                else if (id === "evening") onCompleteEvening();
                else onCompleteSleep();
              }}
            >
              <i />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="now-status" role="status">
          <strong>{story.title}</strong>
          <span>{story.detail}</span>
        </div>

        {(streaks.focusStreakDays > 0 || streaks.pathStreakDays > 0) && (
          <div className="streak-row">
            {streaks.focusStreakDays > 0 ? (
              <button type="button" className="streak-chip pressable" onClick={onOpenFocus}>
                <i /> {streaks.focusStreakDays}d focus streak
              </button>
            ) : null}
            {streaks.pathStreakDays > 0 ? (
              <span className="streak-chip soft">
                <i /> {streaks.pathStreakDays}d path streak
              </span>
            ) : null}
            <span className="streak-chip soft">{streaks.totalFocusMins}m lifetime focus</span>
          </div>
        )}

        <h1 className="now-headline">{headline}</h1>
        <p className="now-fact">
          {hasSignal
            ? `${formatDuration(summary!.totalMs)} on this desk · ~${deep}% deep work · ${focusTodayCount} focus blocks`
            : "Use your apps as usual — real attention appears here."}
        </p>

        <div className="path-card">
          <div className="path-card-head">
            <strong>Today’s path</strong>
            <span>
              {doneCount}/3
              {allQuestsDone(path) ? " · complete" : ""}
            </span>
          </div>
          {allQuestsDone(path) ? (
            <p className="muted">Path complete — protect evening when you’re ready.</p>
          ) : nextQuest ? (
            <div className="path-next">
              <div>
                <strong>{nextQuest.title}</strong>
                <p>{nextQuest.body}</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => {
                  if (nextQuest.id === "brief") {
                    onRefreshBrief();
                    onCompleteQuest("brief");
                  } else if (nextQuest.id === "boundary") onOpenLimits();
                  else onStartFocus();
                }}
              >
                {nextQuest.actionLabel}
              </button>
            </div>
          ) : null}
          <div className="path-quests">
            {TODAY_QUESTS.map((q) => {
              const done =
                q.id === "brief"
                  ? path.briefDone
                  : q.id === "boundary"
                    ? path.boundaryDone
                    : path.focusDone;
              return (
                <span key={q.id} className={done ? "done" : ""}>
                  {done ? "✓" : "○"} {q.title}
                </span>
              );
            })}
          </div>
        </div>

        <div className="now-cta">
          {focusActive ? (
            <button type="button" className="btn btn-primary" onClick={onOpenFocus}>
              Open focus timer
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onStartFocus}>
              Start 25m focus
            </button>
          )}
          <button type="button" className="btn btn-quiet" onClick={onOpenLimits}>
            Limits
          </button>
          <button type="button" className="btn btn-quiet" onClick={onOpenDesk}>
            Desk
          </button>
          <button type="button" className="btn btn-quiet" onClick={onOpenCoach}>
            Ask Nova
          </button>
        </div>

        <div className="insight-row">
          {insights.map((ins) => (
            <button
              key={ins.id}
              type="button"
              className={`insight-card ${ins.tone}`}
              onClick={() => {
                if (ins.action === "limits") onOpenLimits();
                else if (ins.action === "focus") onStartFocus();
                else if (ins.action === "coach") onOpenCoach();
                else if (ins.action === "report") onOpenReport();
              }}
            >
              <em>{ins.metricLabel}</em>
              <strong>{ins.metricValue}</strong>
              <span>{ins.title}</span>
              <p>{ins.body}</p>
            </button>
          ))}
        </div>

        <aside className="now-note">
          <div className="now-note-head">
            <p className="now-note-label">{hour >= 17 ? "Evening note" : "Nova’s note"}</p>
            <button type="button" className="linkish" onClick={onRefreshBrief} disabled={briefBusy}>
              {briefBusy ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {brief?.bullets?.length ? (
            <ul>
              {brief.bullets.slice(0, 3).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              {hasSignal
                ? "Pull a fresh coach note anytime — it uses today’s live capture."
                : "After a little capture, Nova can summarize what deserves protection."}
            </p>
          )}
          {hour >= 17 && !path.eveningDone ? (
            <button type="button" className="btn btn-quiet btn-small" onClick={onCompleteEvening}>
              Mark evening wind-down
            </button>
          ) : null}
        </aside>
      </section>

      <aside className="now-rail">
        <div className="rail-card">
          <p className="rail-label">At a glance</p>
          <div className="rail-metrics">
            <div>
              <strong>{formatDuration(summary?.totalMs ?? 0)}</strong>
              <span>Tracked</span>
            </div>
            <div>
              <strong>{deep}%</strong>
              <span>Deep</span>
            </div>
            <div>
              <strong>{limits.filter((l) => l.enabled).length}</strong>
              <span>Limits</span>
            </div>
          </div>
          {summary?.currentApp ? (
            <p className="rail-now">
              Foreground · <em>{summary.currentApp}</em>
            </p>
          ) : (
            <p className="rail-now muted">Waiting for foreground activity</p>
          )}
        </div>

        <div className={`rail-card energy-${energy.level}`}>
          <p className="rail-label">Energy</p>
          <strong>{energy.label}</strong>
          <p className="rail-copy">{energy.body}</p>
        </div>

        {afterMs > 15 * 60_000 ? (
          <div className="rail-card warn">
            <p className="rail-label">After hours</p>
            <p className="rail-copy">
              ~{formatDuration(afterMs)} of evening spill patterns. Protect sleep silence in Limits.
            </p>
            <button type="button" className="btn btn-quiet btn-small" onClick={onCompleteSleep}>
              Protect tonight
            </button>
          </div>
        ) : null}

        <div className="rail-card">
          <p className="rail-label">This week</p>
          <div className="week-bars" aria-label="Seven-day desk time">
            {week.map((d) => (
              <div key={d.dateKey} className="week-col" title={`${d.weekday}: ${formatDuration(d.totalMs)}`}>
                <div className="week-bar-track">
                  <i style={{ height: `${Math.max(4, (d.totalMs / maxWeek) * 100)}%` }} />
                </div>
                <span>{(d.weekday ?? "?").slice(0, 1)}</span>
              </div>
            ))}
          </div>
          <button type="button" className="linkish" onClick={onOpenReport}>
            Open weekly report →
          </button>
        </div>

        <div className="rail-card">
          <p className="rail-label">Intentions</p>
          <form className="intent-form" onSubmit={submitIntention}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="One thing to protect…"
              aria-label="Add intention"
            />
            <button type="submit" className="btn btn-primary btn-small" disabled={!draft.trim()}>
              Add
            </button>
          </form>
          {openIntentions.length === 0 ? (
            <p className="rail-copy muted">No open intentions — add one or open Desk.</p>
          ) : (
            <ul className="intent-list">
              {openIntentions.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => onToggleIntention(i.id)}>
                    {i.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {hasSignal && summary ? (
          <div className="rail-card">
            <p className="rail-label">Top apps today</p>
            <div className="now-quiet-list dense">
              {summary.byApp.slice(0, 5).map((row) => (
                <div key={row.appKey} className="now-quiet-row">
                  <span>{row.displayName}</span>
                  <span>{formatDuration(row.durationMs)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
