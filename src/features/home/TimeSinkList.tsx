import { formatDuration } from "../../lib/native";
import { sinkStateLabel, type TimeSink } from "../../lib/watch";

export function TimeSinkList({
  sinks,
  totalMs,
  onLimit,
  onReviewLimit,
  onFocus,
  onCoach,
}: {
  sinks: TimeSink[];
  totalMs: number;
  onLimit: (label: string) => void;
  onReviewLimit: () => void;
  onFocus: (label: string) => void;
  onCoach: (label: string) => void;
}) {
  if (sinks.length === 0) {
    return (
      <section className="sink-card" aria-label="Taking your time">
        <p className="rail-label">Taking your time</p>
        <p className="sink-empty">
          Use this PC as usual. Apps that eat attention — including ones still running in the
          background — show up here with how long, and what to do.
        </p>
      </section>
    );
  }

  return (
    <section className="sink-card" aria-label="Taking your time">
      <div className="sink-head">
        <p className="rail-label">Taking your time</p>
        <span className="sink-total">{formatDuration(totalMs)} today</span>
      </div>
      <ul className="sink-list">
        {sinks.map((sink) => (
          <li key={`${sink.appKey}-${sink.categoryId}`} className={sink.state === "now" ? "now" : ""}>
            <div className="sink-main">
              <div className="sink-name">
                <strong>{sink.displayName}</strong>
                <span className={`sink-state ${sink.state}`}>{sinkStateLabel(sink.state)}</span>
                <span className="sink-cat">{sink.categoryLabel}</span>
              </div>
              <div className="sink-bar" aria-hidden>
                <i style={{ width: `${Math.max(6, Math.round(sink.share * 100))}%` }} />
              </div>
            </div>
            <strong className="sink-mins">
              {sink.durationMs > 0 ? formatDuration(sink.durationMs) : "just now"}
            </strong>
            <div className="sink-actions">
              {sink.hasLimit ? (
                <button type="button" className="linkish" onClick={onReviewLimit}>
                  Review limit
                </button>
              ) : (
                <button type="button" className="linkish" onClick={() => onLimit(sink.displayName)}>
                  Limit
                </button>
              )}
              <button type="button" className="linkish" onClick={() => onFocus(sink.displayName)}>
                Focus
              </button>
              <button type="button" className="linkish" onClick={() => onCoach(sink.displayName)}>
                Coach
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="sink-note">
        Foreground attention, not CPU. “Still running” means the app is open even if it isn’t in
        front. Idle isn’t counted.
      </p>
    </section>
  );
}
