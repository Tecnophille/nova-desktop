import { useState, type FormEvent } from "react";
import {
  addMoment,
  loadMoments,
  removeMoment,
  type Moment,
} from "../../lib/moments";

const MOODS: Array<{ id: Moment["mood"]; label: string }> = [
  { id: "clear", label: "Clear" },
  { id: "calm", label: "Calm" },
  { id: "busy", label: "Busy" },
  { id: "restless", label: "Restless" },
];

/** Quiet journal — in-depth Attention OS texture, not a feed. */
export function MomentsPanel({
  onSaved,
}: {
  onSaved?: (text: string) => void;
}) {
  const [items, setItems] = useState<Moment[]>(() => loadMoments());
  const [text, setText] = useState("");
  const [mood, setMood] = useState<Moment["mood"]>("clear");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    addMoment(text, mood);
    setItems(loadMoments());
    onSaved?.(text.trim());
    setText("");
  }

  return (
    <section className="desk-panel moments-panel">
      <div className="panel-head">
        <h2>Moments</h2>
        <span className="status">Local · private</span>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        Capture how attention feels — not another task list.
      </p>
      <form className="moments-form" onSubmit={submit}>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What just pulled you — or what you’re protecting…"
          rows={3}
          aria-label="New moment"
        />
        <div className="desk-chips">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`chip ${mood === m.id ? "on" : ""}`}
              onClick={() => setMood(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <button type="submit" className="btn btn-primary btn-small" disabled={!text.trim()}>
          Save moment
        </button>
      </form>
      <ul className="desk-list" style={{ marginTop: 12 }}>
        {items.length === 0 ? (
          <li>
            <div className="desk-list-main">
              <strong>No moments yet</strong>
              <span className="muted">Write one after a focus block or nudge.</span>
            </div>
          </li>
        ) : (
          items.slice(0, 8).map((m) => (
            <li key={m.id}>
              <div className="desk-list-main">
                <strong>{m.text}</strong>
                <span className="muted">
                  {m.mood} ·{" "}
                  {new Date(m.createdAt).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <button type="button" className="linkish" onClick={() => {
                removeMoment(m.id);
                setItems(loadMoments());
              }}>
                Remove
              </button>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
