import { useEffect, useMemo, useState } from "react";

const DEFAULT_STEPS = [
  "Reading your desk",
  "Checking limits",
  "Finding the next move",
];

function stepsFor(prompt?: string): string[] {
  const q = (prompt || "").toLowerCase();
  if (q.includes("limit") || q.includes("block") || q.includes("clickup") || q.includes("slack")) {
    return ["Checking limits", "Weighing today so far", "Choosing a soft limit"];
  }
  if (q.includes("focus") || q.includes("plan") || q.includes("25") || q.includes("next")) {
    return ["Looking at open work", "Protecting the next block", "Choosing one move"];
  }
  if (q.includes("break") || q.includes("tired") || q.includes("overwhelm")) {
    return ["Noticing the load", "Finding a short reset", "Keeping it kind"];
  }
  return DEFAULT_STEPS;
}

export function ThinkingStatus({ prompt }: { prompt?: string }) {
  const steps = useMemo(() => stepsFor(prompt), [prompt]);
  const [i, setI] = useState(0);

  useEffect(() => {
    setI(0);
    const t = window.setInterval(() => setI((n) => (n + 1) % steps.length), 1600);
    return () => window.clearInterval(t);
  }, [steps]);

  return (
    <div className="nova-think-row" aria-live="polite" aria-label={`Thinking. ${steps[i]}`}>
      <span className="nova-think-spark" aria-hidden="true">
        <span />
        <span />
      </span>
      <div className="nova-think-copy">
        <strong className="nova-think-shimmer">Thinking</strong>
        <em key={steps[i]}>{steps[i]}</em>
      </div>
    </div>
  );
}
