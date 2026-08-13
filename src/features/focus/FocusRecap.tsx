import { useState } from "react";
import { suggestRecapPull } from "../../lib/protect";
import type { FocusSession } from "../../lib/storage";

const PULLS = ["Nothing much", "Browser", "Chat / meetings", "Entertainment", "Something else"];

/** Recap is the signature: name the pull, then recover → limit. */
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
  const [pull, setPull] = useState(() => suggestRecapPull(currentApp));

  return (
    <div className="nudge-layer" role="dialog" aria-modal="true" aria-labelledby="recap-title">
      <div className="nudge-card recap-card">
        <p className="nudge-kicker">Close the loop</p>
        <h2 id="recap-title">{session.durationMin} minutes protected</h2>
        <p>
          Recap is the signature — name what pulled you, then we can limit it.
          {currentApp ? ` Last seen on ${currentApp}.` : ""}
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
            Skip recap
          </button>
        </div>
      </div>
    </div>
  );
}
