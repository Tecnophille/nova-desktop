import { useEffect, useState } from "react";

export type CelebrationKind = "focus" | "path" | "limit" | "generic";

export type Celebration = {
  id: string;
  kind: CelebrationKind;
  title: string;
  body: string;
};

/** Full-screen calm celebration — Granola quiet + Duolingo payoff. */
export function CelebrationBurst({
  celebration,
  onDone,
}: {
  celebration: Celebration | null;
  onDone: () => void;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!celebration) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const t = window.setTimeout(() => {
      setVisible(false);
      onDone();
    }, 3200);
    return () => window.clearTimeout(t);
  }, [celebration, onDone]);

  if (!celebration || !visible) return null;

  return (
    <div className="cele-layer" role="status" aria-live="polite">
      <div className="cele-bloom" aria-hidden>
        {Array.from({ length: 18 }).map((_, i) => (
          <i key={i} style={{ ["--i" as string]: i }} />
        ))}
      </div>
      <div className="cele-card">
        <div className="cele-orb" aria-hidden />
        <p className="cele-kicker">
          {celebration.kind === "focus"
            ? "Focus locked"
            : celebration.kind === "path"
              ? "Path complete"
              : celebration.kind === "limit"
                ? "Boundary set"
                : "Nice"}
        </p>
        <h2>{celebration.title}</h2>
        <p>{celebration.body}</p>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Continue
        </button>
      </div>
    </div>
  );
}
