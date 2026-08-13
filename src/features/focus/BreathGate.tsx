import { useEffect, useState } from "react";

/** Three inhale / exhale pairs, then the block starts. */
export function BreathGate({
  onDone,
  onSkip,
}: {
  onDone: () => void;
  onSkip: () => void;
}) {
  const [step, setStep] = useState(0);
  const inhaling = step % 2 === 0;
  const cycle = Math.min(3, Math.floor(step / 2) + 1);
  const done = step >= 6;

  useEffect(() => {
    if (done) {
      const t = window.setTimeout(onDone, 380);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setStep((s) => s + 1), 1600);
    return () => window.clearTimeout(t);
  }, [step, done, onDone]);

  return (
    <div className="nudge-layer" role="dialog" aria-modal="true" aria-labelledby="breath-title">
      <div className="nudge-card breath-card">
        <p className="nudge-kicker">Settle · breath {Math.min(cycle, 3)} / 3</p>
        <div className={`breath-orb ${inhaling ? "step-0" : "step-2"}`} aria-hidden />
        <h2 id="breath-title">{done ? "Begin" : inhaling ? "Inhale" : "Exhale"}</h2>
        <p>Three quiet breaths, then the block starts.</p>
        <button type="button" className="btn btn-quiet" onClick={onSkip}>
          Skip and start
        </button>
      </div>
    </div>
  );
}
