import { useState } from "react";
import type { FocusSession } from "../../lib/storage";

const PULLS = ["Nothing much", "Browser", "Chat / meetings", "Entertainment", "Something else"];

/** Granola-style debrief after a focus block. */
export function FocusRecap({
  session,
  currentApp,
  onSave,
  onSkip,
}: {
  session: FocusSession;
  currentApp: string | null;
  onSave: (note: string, pull: string) => void;
  onSkip: () => void;
}) {
  const [note, setNote] = useState("");
  const [pull, setPull] = useState(PULLS[0]!);

  return (
    <div className="nudge-layer" role="dialog" aria-modal="true" aria-labelledby="recap-title">
      <div className="nudge-card recap-card">
        <p className="nudge-kicker">Focus recap</p>
        <h2 id="recap-title">{session.durationMin} minutes protected</h2>
        <p>
          {session.title}
          {currentApp ? ` · last seen on ${currentApp}` : ""}. What actually happened?
        </p>
        <div className="desk-chips" style={{ marginTop: 4 }}>
          {PULLS.map((p) => (
            <button
              key={p}
              type="button"
              className={`chip ${pull === p ? "on" : ""}`}
              onClick={() => setPull(p)}
            >
              {p}
            </button>
          ))}
        </div>
        <textarea
          className="recap-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="One sentence — what you finished, or what pulled you…"
          rows={3}
        />
        <div className="nudge-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onSave(note.trim() || session.title, pull)}
          >
            Save recap
          </button>
          <button type="button" className="btn btn-quiet" onClick={onSkip}>
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}
