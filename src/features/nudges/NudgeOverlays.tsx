import { useState, type FormEvent } from "react";
import type { ActiveNudge } from "../../lib/storage";

export function SoftNudgeOverlay({
  nudge,
  onDismiss,
  onExtend,
  onFocus,
  onOpenLimits,
  onAskCoach,
}: {
  nudge: ActiveNudge;
  onDismiss: () => void;
  onExtend: () => void;
  onFocus: () => void;
  onOpenLimits: () => void;
  onAskCoach: () => void;
}) {
  return (
    <div className="nudge-layer" role="dialog" aria-modal="true" aria-labelledby="soft-nudge-title">
      <div className="nudge-card soft">
        <p className="nudge-kicker">
          Soft limit · tray toast · {nudge.level === 1 ? "heads-up" : nudge.level === 2 ? "at your limit" : "over your limit"}
        </p>
        <h2 id="soft-nudge-title">{nudge.title}</h2>
        <p>{nudge.body}</p>
        <p className="nudge-meta">
          {nudge.label} · {nudge.usedMins} of {nudge.softMins} min today
          {nudge.trigger === "focus_gate" ? " · during focus" : ""}
        </p>
        <div className="nudge-actions">
          <button type="button" className="btn btn-primary" onClick={onDismiss}>
            Got it
          </button>
          <button type="button" className="btn btn-quiet" onClick={onExtend}>
            5 more minutes
          </button>
          <button type="button" className="btn btn-quiet" onClick={onFocus}>
            Switch to focus
          </button>
          <button type="button" className="btn btn-quiet" onClick={onAskCoach}>
            Ask Coach
          </button>
          <button type="button" className="linkish" onClick={onOpenLimits}>
            Edit limit
          </button>
        </div>
      </div>
    </div>
  );
}

export function HardNudgeOverlay({
  nudge,
  onStayAway,
  onUnlock,
  onFocus,
  os = false,
}: {
  nudge: ActiveNudge;
  onStayAway: () => void;
  onUnlock: (reason: string) => boolean;
  onFocus: () => void;
  os?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const ok = onUnlock(reason);
    if (!ok) setErr("Add a short reason (3+ characters) to unlock for 15 minutes.");
  }

  return (
    <div
      className={`nudge-layer hard${os ? " os-overlay" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hard-nudge-title"
    >
      <div className="nudge-card hard">
        <p className="nudge-kicker">Hard limit · app paused</p>
        <h2 id="hard-nudge-title">{nudge.title}</h2>
        <p>{nudge.body}</p>
        <p className="nudge-meta">
          {nudge.label} · hard {nudge.hardMins ?? "—"} min · used {nudge.usedMins} min
        </p>
        <p className="nudge-honest">
          The app is paused. Opening it again pauses it until you stay off, start focus, or unlock 15
          minutes. Quit Nova to resume everything.
        </p>
        <div className="nudge-actions">
          <button type="button" className="btn btn-primary" onClick={onStayAway}>
            Stay off this app
          </button>
          <button type="button" className="btn btn-quiet" onClick={onFocus}>
            Start focus instead
          </button>
        </div>
        <form className="hard-unlock" onSubmit={submit}>
          <label>
            Unlock for 15 minutes
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why do you need this right now?"
            />
          </label>
          {err ? <p className="status err">{err}</p> : null}
          <button type="submit" className="btn btn-quiet">
            Unlock temporarily
          </button>
        </form>
      </div>
    </div>
  );
}
