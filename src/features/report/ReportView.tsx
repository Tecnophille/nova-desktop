import { buildWeeklyReport } from "../../lib/insights";
import type { WeekDay } from "../../lib/native";
import type { FocusSession } from "../../lib/storage";

export function ReportView({
  week,
  focusHistory,
  isPro,
  onOpenPaywall,
  onCommit,
}: {
  week: WeekDay[];
  focusHistory: FocusSession[];
  isPro: boolean;
  onOpenPaywall: () => void;
  onCommit: (text: string) => void;
}) {
  const focusMins = focusHistory.filter((h) => h.completed).reduce((n, h) => n + h.durationMin, 0);
  const report = buildWeeklyReport(week, focusMins);

  return (
    <div className="content report-layout page-enter">
      <header className="mode-head">
        <div>
          <p className="mode-kicker">Weekly report</p>
          <h1>{report.headline}</h1>
          <p className="mode-sub">
            A look back — useful, not the main loop. Live reminders and focus still matter more.
          </p>
        </div>
      </header>

      {!isPro ? (
        <div className="desk-panel warn-panel">
          <strong>Pro unlocks the full weekly narrative</strong>
          <p className="muted">Free still shows local totals. Upgrade for richer coach framing.</p>
          <button type="button" className="btn btn-primary btn-small" onClick={onOpenPaywall}>
            Unlock Pro
          </button>
        </div>
      ) : null}

      <ul className="report-bullets">
        {report.bullets.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>

      <div className="week-bars tall" aria-label="Week trend">
        {week.map((d) => {
          const max = Math.max(1, ...week.map((x) => x.totalMs));
          return (
            <div key={d.dateKey} className="week-col" title={d.weekday}>
              <div className="week-bar-track">
                <i style={{ height: `${Math.max(4, (d.totalMs / max) * 100)}%` }} />
              </div>
              <span>{(d.weekday ?? "??").slice(0, 2)}</span>
            </div>
          );
        })}
      </div>

      <section className="desk-panel" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <h2>Next-week commitment</h2>
        </div>
        <p>{report.commitment}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onCommit(report.commitment)}
        >
          Save as intention
        </button>
      </section>
    </div>
  );
}
