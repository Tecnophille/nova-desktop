import { TeachLoop } from "../delight/TeachLoop";

/** First-run explainer — three moves, then gone. */
export function HowItWorks({ onDismiss }: { onDismiss: () => void }) {
  return (
    <aside className="how-card" aria-label="How Nova works">
      <div className="how-card-head">
        <p className="rail-label">How Nova works</p>
        <button type="button" className="linkish" onClick={onDismiss}>
          Got it
        </button>
      </div>
      <p className="how-one-liner">
        Nova watches this PC, shows what’s taking time, then protects it with you.
      </p>
      <div className="how-gifs three">
        <div>
          <TeachLoop scene="day" size="sm" />
          <strong>Watch</strong>
          <span>Apps eating time — even if they’re running in the background.</span>
        </div>
        <div>
          <TeachLoop scene="soft" size="sm" />
          <strong>Protect</strong>
          <span>Focus timer + limits. Soft toast. Hard stays on top.</span>
        </div>
        <div>
          <TeachLoop scene="coach" size="sm" />
          <strong>Coach</strong>
          <span>Ask when you want a second opinion.</span>
        </div>
      </div>
    </aside>
  );
}
