import { TeachLoop } from "../delight/TeachLoop";

/** First-run explainer — three steps, then gone. */
export function HowItWorks({ onDismiss }: { onDismiss: () => void }) {
  return (
    <aside className="how-card" aria-label="How Nova works">
      <div className="how-card-head">
        <p className="rail-label">How Nova works</p>
        <button type="button" className="linkish" onClick={onDismiss}>
          Got it
        </button>
      </div>
      <div className="how-gifs">
        <div>
          <TeachLoop scene="day" size="sm" />
          <strong>Watch</strong>
          <span>Nova sees this PC. Local unless you sync.</span>
        </div>
        <div>
          <TeachLoop scene="soft" size="sm" />
          <strong>Limit</strong>
          <span>A tap, not a lock.</span>
        </div>
        <div>
          <TeachLoop scene="focus" size="sm" />
          <strong>Focus</strong>
          <span>Protect a stretch, then recap.</span>
        </div>
      </div>
    </aside>
  );
}
