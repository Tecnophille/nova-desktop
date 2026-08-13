import { useMemo, useState, type FormEvent } from "react";
import {
  afterHoursMs,
  buildInsights,
  energySignal,
} from "../../lib/insights";
import type { NextMove } from "../../lib/nextAction";
import { formatDuration, type TodaySummary, type WeekDay } from "../../lib/native";
import type { DayBrief } from "../../lib/edge";
import {
  TODAY_QUESTS,
  allQuestsDone,
  questsDoneCount,
  type TodayQuestState,
} from "../../lib/path";
import type { AppLimit, Intention, Task } from "../../lib/storage";
import { HowItWorks } from "../guide/HowItWorks";

function deepShare(summary: TodaySummary | null): number {
  if (!summary || summary.totalMs <= 0) return 0;
  const deep = summary.byCategory.find((c) => c.categoryId === "deep_work")?.durationMs ?? 0;
  return Math.round((deep / summary.totalMs) * 100);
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
  nextMove,
  showHow,
  onDismissHow,
  onNextPrimary,
  onNextSecondary,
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
  sessionMins,
  onProtectDistractor,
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
  nextMove: NextMove;
  showHow: boolean;
  onDismissHow: () => void;
  onNextPrimary: () => void;
  onNextSecondary: () => void;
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
  sessionMins?: number;
  onProtectDistractor?: (label: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const hasSignal = Boolean(summary && summary.totalMs > 0);
  const firstName = (name ?? "").trim().split(/\s+/)[0] || null;
  const deep = deepShare(summary);
  const maxWeek = Math.max(1, ...week.map((d) => d.totalMs));
  const openTasks = tasks.filter((t) => t.status !== "done").length;
  const insights = useMemo(() => buildInsights(summary, limits), [summary, limits]);
  const energy = useMemo(() => energySignal(summary), [summary]);
  const afterMs = useMemo(() => afterHoursMs(summary), [summary]);
  const doneCount = questsDoneCount(path);
  const openIntentions = intentions.filter((i) => !i.done).slice(0, 4);
  const hour = new Date().getHours();
  const showStretch =
    Boolean(summary?.currentApp && (sessionMins ?? 0) >= 3) && nextMove.id !== "limit-stretch";

  function submitIntention(e: FormEvent) {
    e.preventDefault();
    onAddIntention(draft);
    setDraft("");
  }

  const liveLine = focusActive
    ? `${focusPaused ? "Paused" : "Focus live"} · ${Math.floor(remainingSec / 60)}m left`
    : summary?.currentApp
      ? `On ${summary.currentApp}${hasSignal ? ` · ${formatDuration(summary.totalMs)} today · ${focusTodayCount} focus blocks` : ""}`
      : "Listening on this PC — just use your apps.";

  return (
    <div className="now-frame page-enter">
      <section className="now">
        <p className="now-kicker">{firstName ? `${firstName} · today` : "Today on this PC"}</p>

        {showHow ? <HowItWorks onDismiss={onDismissHow} /> : null}

        <div className="day-arc" aria-label="Day loop: note, limit, focus, evening, sleep">
          {(
            [
              ["brief", path.briefDone, "Note"],
              ["boundary", path.boundaryDone, "Limit"],
              ["focus", path.focusDone, "Focus"],
              ["evening", path.eveningDone, "Evening"],
              ["sleep", path.sleepDone, "Sleep"],
            ] as const
          ).map(([id, done, label]) => (
            <button
              key={id}
              type="button"
              className={`day-arc-step ${done ? "done" : ""} ${
                !done &&
                (
                  (id === "brief" && !path.briefDone) ||
                  (id === "boundary" && path.briefDone && !path.boundaryDone) ||
                  (id === "focus" && path.briefDone && path.boundaryDone && !path.focusDone) ||
                  (id === "evening" && path.briefDone && path.boundaryDone && path.focusDone && !path.eveningDone) ||
                  (id === "sleep" && path.eveningDone && !path.sleepDone)
                )
                  ? "next"
                  : ""
              }`}
              title={
                id === "brief"
                  ? "Today’s note"
                  : id === "boundary"
                    ? "One limit"
                    : id === "focus"
                      ? "One focus block"
                      : id === "evening"
                        ? "Wind down"
                        : "Sleep silence"
              }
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

        <p className="now-status-line">{liveLine}</p>

        <article className="next-card">
          <p className="rail-label">{nextMove.kicker}</p>
          <h1 className="now-headline">{nextMove.title}</h1>
          <p className="now-fact">{nextMove.why}</p>
          <div className="now-cta">
            <button type="button" className="btn btn-primary" onClick={onNextPrimary}>
              {nextMove.primary}
            </button>
            {nextMove.secondaryLabel ? (
              <button type="button" className="btn btn-quiet" onClick={onNextSecondary}>
                {nextMove.secondaryLabel}
              </button>
            ) : null}
            <button type="button" className="btn btn-quiet" onClick={onOpenCoach}>
              Ask Nova
            </button>
          </div>
        </article>

        {showStretch && summary?.currentApp ? (
          <div className="stretch-card">
            <div>
              <p className="rail-label">This stretch</p>
              <strong>
                {sessionMins}m on {summary.currentApp}
              </strong>
              <p className="muted">Same app, continuously. Limit it or protect a focus block.</p>
            </div>
            <div className="now-cta" style={{ marginTop: 0 }}>
              <button type="button" className="btn btn-quiet btn-small" onClick={onStartFocus}>
                Start focus
              </button>
              {onProtectDistractor ? (
                <button
                  type="button"
                  className="btn btn-quiet btn-small"
                  onClick={() => onProtectDistractor(summary.currentApp!)}
                >
                  Limit this app
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {(streaks.focusStreakDays > 0 || streaks.pathStreakDays > 0) && (
          <div className="streak-row">
            {streaks.focusStreakDays > 0 ? (
              <button type="button" className="streak-chip pressable" onClick={onOpenFocus}>
                <i /> {streaks.focusStreakDays}d focus
              </button>
            ) : null}
            {streaks.pathStreakDays > 0 ? (
              <span className="streak-chip soft">
                <i /> {streaks.pathStreakDays}d day loop
              </span>
            ) : null}
            <span className="streak-chip soft">{streaks.totalFocusMins}m lifetime focus</span>
          </div>
        )}

        <div className="path-card compact">
          <div className="path-card-head">
            <strong>Day loop</strong>
            <span>
              {doneCount}/3
              {allQuestsDone(path) ? " · done" : ""}
            </span>
          </div>
          <p className="muted path-explain">Note → limit → focus. Evening and sleep are optional.</p>
          <div className="path-quests">
            {TODAY_QUESTS.map((q) => {
              const done =
                q.id === "brief" ? path.briefDone : q.id === "boundary" ? path.boundaryDone : path.focusDone;
              return (
                <span key={q.id} className={done ? "done" : ""}>
                  {done ? "✓" : "○"} {q.title}
                </span>
              );
            })}
          </div>
        </div>

        <div className="insight-row">
          {insights.map((ins) => (
            <button
              key={ins.id}
              type="button"
              className={`insight-card ${ins.tone}`}
              onClick={() => {
                if (ins.id === "top-distractor" && onProtectDistractor && ins.actionLabel !== "Review limits") {
                  onProtectDistractor(ins.title);
                  return;
                }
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
              {ins.actionLabel ? <em className="insight-action">{ins.actionLabel}</em> : null}
            </button>
          ))}
        </div>

        <aside className="now-note">
          <div className="now-note-head">
            <p className="now-note-label">{hour >= 17 ? "Evening note" : "Today’s note"}</p>
            <button type="button" className="linkish" onClick={onRefreshBrief} disabled={briefBusy}>
              {briefBusy ? "Writing…" : "Refresh"}
            </button>
          </div>
          {brief?.headline ? <p className="note-headline">{brief.headline}</p> : null}
          {brief?.bullets?.length ? (
            <ul>
              {brief.bullets.slice(0, 3).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              {hasSignal
                ? "Refresh to get a short coach note from today’s capture."
                : "After a little use, Nova can say what deserves protection."}
            </p>
          )}
          {hour >= 17 && !path.eveningDone ? (
            <button type="button" className="btn btn-quiet btn-small" onClick={onCompleteEvening}>
              Mark evening done
            </button>
          ) : null}
        </aside>
      </section>

      <aside className="now-rail">
        <div className="rail-card">
          <p className="rail-label">On this PC</p>
          <div className="rail-metrics">
            <div>
              <strong>{formatDuration(summary?.totalMs ?? 0)}</strong>
              <span>Time today</span>
            </div>
            <div>
              <strong>{deep}%</strong>
              <span>Deep work</span>
            </div>
            <div>
              <strong>{openTasks}</strong>
              <span>Open tasks</span>
            </div>
          </div>
          {summary?.currentApp ? (
            <p className="rail-now">
              Now · <em>{summary.currentApp}</em>
            </p>
          ) : (
            <p className="rail-now muted">Waiting for an app to come to the front</p>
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
              ~{formatDuration(afterMs)} of evening spill. Sleep silence keeps nudges quiet overnight.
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
            Weekly report →
          </button>
        </div>

        <div className="rail-card">
          <p className="rail-label">Protect today</p>
          <form className="intent-form" onSubmit={submitIntention}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="One thing that matters…"
              aria-label="Add intention"
            />
            <button type="submit" className="btn btn-primary btn-small" disabled={!draft.trim()}>
              Add
            </button>
          </form>
          {openIntentions.length === 0 ? (
            <p className="rail-copy muted">
              Name one thing, then start focus. Or{" "}
              <button type="button" className="linkish" onClick={onOpenDesk}>
                open Desk
              </button>
              .
            </p>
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
            <p className="rail-label">Where time went</p>
            <div className="now-quiet-list dense">
              {summary.byApp.slice(0, 5).map((row) => (
                <div key={row.appKey} className="now-quiet-row">
                  <span>{row.displayName}</span>
                  <span>{formatDuration(row.durationMs)}</span>
                  {onProtectDistractor ? (
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => onProtectDistractor(row.displayName)}
                    >
                      Limit
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
