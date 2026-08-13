import { useEffect, useRef, useState, type FormEvent } from "react";
import { addMoment, type Moment } from "../../lib/moments";

const MOODS: Array<{ id: Moment["mood"]; label: string }> = [
  { id: "clear", label: "Clear" },
  { id: "calm", label: "Calm" },
  { id: "busy", label: "Busy" },
  { id: "restless", label: "Restless" },
];

export function QuickMoment({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const [mood, setMood] = useState<Moment["mood"]>("clear");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) {
      setText("");
      return;
    }
    const t = window.setTimeout(() => ref.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    addMoment(text, mood);
    onSaved(text.trim());
    onClose();
  }

  return (
    <div className="nudge-layer" role="dialog" aria-modal="true" aria-labelledby="qm-title">
      <div className="nudge-card">
        <p className="nudge-kicker">Quick moment</p>
        <h2 id="qm-title">Capture how attention feels</h2>
        <form onSubmit={submit} className="moments-form">
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What just pulled you — or what you’re protecting…"
            rows={3}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
            }}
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
          <div className="nudge-actions">
            <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
              Save
            </button>
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
