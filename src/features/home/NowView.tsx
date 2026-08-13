import { useMemo, useState, type FormEvent } from "react";
import type { NextMove } from "../../lib/nextAction";
import { formatDuration, type TodaySummary } from "../../lib/native";
import type { DayBrief } from "../../lib/edge";
import { questsDoneCount, type TodayQuestState } from "../../lib/path";
import type { AppLimit, Intention } from "../../lib/storage";
import { buildTimeSinks } from "../../lib/watch";
import { HowItWorks } from "../guide/HowItWorks";
import { TitleCapturePrompt } from "../guide/TitleCapturePrompt";
import { TimeSinkList } from "./TimeSinkList";

export function NowView({
  summary,
  brief,
  name,
  focusActive,
  focusPaused,
  remainingSec,
  focusTodayCount,
  intentions,
  limits,
  path,
  nextMove,
  showHow,
  onDismissHow,
  showTitlePrompt,
  onEnableTitles,
  onDismissTitlePrompt,
  onNextPrimary,
  onNextSecondary,
  onStartFocus,
  onOpenCoach,
  onOpenDesk,
  onOpenFocus,
  onOpenLimits,
  onAddIntention,
  onToggleIntention,
  onRefreshBrief,
  briefBusy,
  streaks,
  onProtectDistractor,
}: {
  summary: TodaySummary | null;
  brief: DayBrief | null;
  name: string | null;
  focusActive: boolean;
  focusPaused: boolean;
  remainingSec: number;
  focusTodayCount: number;
  intentions: Intention[];
  limits: AppLimit[];
  path: TodayQuestState;
  nextMove: NextMove;
  showHow: boolean;
  onDismissHow: () => void;
  showTitlePrompt?: boolean;
  onEnableTitles?: () => void;
  onDismissTitlePrompt?: () => void;
  onNextPrimary: () => void;
  onNextSecondary: () => void;
  onStartFocus: (title?: string) => void;
  onOpenCoach: (prompt?: string) => void;
  onOpenDesk: () => void;
  onOpenFocus: () => void;
  onOpenLimits: () => void;
  onAddIntention: (text: string) => void;
  onToggleIntention: (id: string) => void;
  onRefreshBrief: () => void;
  briefBusy: boolean;
  streaks: { focusStreakDays: number; pathStreakDays: number; totalFocusMins: number };
  onProtectDistractor?: (label: string, stay?: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const hasSignal = Boolean(summary && summary.totalMs > 0);
  const firstName = (name ?? "").trim().split(/\s+/)[0] || null;
  const sinks = useMemo(() => buildTimeSinks(summary, limits), [summary, limits]);
  const openIntentions = intentions.filter((i) => !i.done).slice(0, 4);
  const doneCount = questsDoneCount(path);

  function submitIntention(e: FormEvent) {
    e.preventDefault();
    onAddIntention(draft);
    setDraft("");
  }

  const liveLine = focusActive
    ? `${focusPaused ? "Paused" : "Focus live"} · ${Math.floor(remainingSec / 60)}m left`
    : summary?.currentApp
      ? `On ${summary.currentApp}${hasSignal ? ` · ${formatDuration(summary.totalMs)} today · ${focusTodayCount} focus blocks` : ""}`
      : "Watching this PC — just use your apps.";

  return (
    <div className="now-frame page-enter now-quiet">
      <div className="now-lead">
        <p className="now-kicker">{firstName ? `${firstName} · today` : "Today on this PC"}</p>
        {showHow ? <HowItWorks onDismiss={onDismissHow} /> : null}
        {!showHow && showTitlePrompt && onEnableTitles && onDismissTitlePrompt ? (
          <TitleCapturePrompt onEnable={onEnableTitles} onDismiss={onDismissTitlePrompt} />
        ) : null}
        <div className="today-pips" aria-label={`Today: note, limit, focus. ${doneCount} of 3 done.`}>
          {(
            [
              ["Note", path.briefDone],
              ["Limit", path.boundaryDone],
              ["Focus", path.focusDone],
            ] as const
          ).map(([label, done]) => (
            <span key={label} className={done ? "done" : ""}>
              <i />
              {label}
            </span>
          ))}
        </div>
        <p className="now-status-line">{liveLine}</p>
        <TimeSinkList
          sinks={sinks}
          totalMs={summary?.totalMs ?? 0}
          onLimit={(label) => onProtectDistractor?.(label, true)}
          onReviewLimit={onOpenLimits}
          onFocus={(label) => onStartFocus(`Away from ${label}`)}
          onCoach={(label) => onOpenCoach(`Talk me out of more time on ${label}.`)}
        />
      </div>

      <section className="now">
        <article className="next-card compact">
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
          </div>
          <button type="button" className="linkish now-coach-link" onClick={() => onOpenCoach()}>
            Ask Coach
          </button>
        </article>

        {brief?.headline ? (
          <p className="now-note-line">
            <span>{brief.headline}</span>
            <button type="button" className="linkish" onClick={onRefreshBrief} disabled={briefBusy}>
              {briefBusy ? "Writing…" : "Refresh"}
            </button>
          </p>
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
                <i /> {streaks.pathStreakDays}d today
              </span>
            ) : null}
          </div>
        )}
      </section>

      <aside className="now-rail">
        <div className="rail-card">
          <p className="rail-label">Watch</p>
          <div className="rail-metrics">
            <div>
              <strong>{formatDuration(summary?.totalMs ?? 0)}</strong>
              <span>Time today</span>
            </div>
            <div>
              <strong>{focusTodayCount}</strong>
              <span>Focus blocks</span>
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
      </aside>
    </div>
  );
}
