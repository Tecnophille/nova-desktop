import { useState, type FormEvent } from "react";
import { ProgressRing } from "../../components/ProgressRing";
import type { FocusSession } from "../../lib/storage";

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const PRESETS = [
  { mins: 15, label: "Reset", blurb: "Clear noise", emoji: "◎" },
  { mins: 25, label: "Sprint", blurb: "One hard thing", emoji: "✦" },
  { mins: 50, label: "Maker", blurb: "Deep stretch", emoji: "◇" },
  { mins: 90, label: "Deep", blurb: "Long protected time", emoji: "◆" },
] as const;

export function FocusView({
  active,
  remainingSec,
  paused,
  history,
  streakDays,
  onStart,
  onStop,
  onTogglePause,
  onAddMinutes,
  onRename,
}: {
  active: FocusSession | null;
  remainingSec: number;
  paused: boolean;
  history: FocusSession[];
  streakDays: number;
  onStart: (mins: number, title?: string) => void;
  onStop: (completed: boolean) => void;
  onTogglePause: () => void;
  onAddMinutes: (mins: number) => void;
  onRename: (title: string) => void;
}) {
  const [customMin, setCustomMin] = useState("25");
  const [title, setTitle] = useState("Focus block");
  const [picked, setPicked] = useState<number | null>(null);

  const todayKey = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const todayDone = history.filter((h) => h.completed && h.startedAt.slice(0, 10) === todayKey);
  const todayMins = todayDone.reduce((n, h) => n + h.durationMin, 0);
  const totalSec = active ? Math.max(1, active.durationMin * 60) : 25 * 60;
  const progress = active ? 1 - remainingSec / totalSec : 0;

  function startCustom(e: FormEvent) {
    e.preventDefault();
    const mins = Math.min(180, Math.max(1, Number(customMin) || 25));
    onStart(mins, title.trim() || "Focus block");
  }

  return (
    <div className="focus-layout">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Focus</p>
          <h1>{active ? (paused ? "Paused" : "In a protected block") : "Protect a stretch"}</h1>
          <p className="mode-sub">
            {active
              ? "Breathe with the ring. Pause, extend, or complete when you’re ready."
              : "Pick a length, name the work — Nova listens quietly in the background."}
          </p>
        </div>
        <div className="focus-today-pill interactive-pill">
          <strong>{todayMins}m</strong>
          <span>
            today · {todayDone.length} blocks
            {streakDays > 0 ? ` · ${streakDays}d streak` : ""}
          </span>
        </div>
      </header>

      <section className="focus-stage">
        {active ? (
          <ProgressRing
            progress={progress}
            size={220}
            stroke={12}
            label={fmt(remainingSec)}
            sub={paused ? "Paused" : active.title}
          />
        ) : (
          <div className="focus-clock idle-pulse">25:00</div>
        )}
        {!active ? <p className="hint">Choose how long to protect</p> : null}

        <div className="actions center">
          {active ? (
            <>
              <button type="button" className="btn btn-primary pressable" onClick={onTogglePause}>
                {paused ? "Resume" : "Pause"}
              </button>
              <button type="button" className="btn btn-quiet pressable" onClick={() => onAddMinutes(5)}>
                +5 minutes
              </button>
              <button type="button" className="btn btn-quiet pressable" onClick={() => onStop(true)}>
                Complete
              </button>
              <button type="button" className="btn btn-quiet pressable" onClick={() => onStop(false)}>
                End early
              </button>
            </>
          ) : null}
        </div>

        {active ? (
          <form
            className="focus-rename"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              onRename(String(fd.get("title") || ""));
            }}
          >
            <input name="title" defaultValue={active.title} aria-label="Rename focus block" />
            <button type="submit" className="btn btn-quiet btn-small">
              Rename
            </button>
          </form>
        ) : (
          <>
            <div className="focus-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.mins}
                  type="button"
                  className={`focus-preset pressable ${picked === p.mins ? "picked" : ""}`}
                  onMouseEnter={() => setPicked(p.mins)}
                  onMouseLeave={() => setPicked(null)}
                  onClick={() => onStart(p.mins, p.label)}
                >
                  <span className="focus-preset-mark" aria-hidden>
                    {p.emoji}
                  </span>
                  <strong>
                    {p.mins}m · {p.label}
                  </strong>
                  <span>{p.blurb}</span>
                </button>
              ))}
            </div>
            <form className="focus-custom" onSubmit={startCustom}>
              <label>
                Minutes
                <input
                  value={customMin}
                  onChange={(e) => setCustomMin(e.target.value)}
                  inputMode="numeric"
                />
              </label>
              <label>
                What are you protecting?
                <input value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <button type="submit" className="btn btn-primary pressable">
                Start custom block
              </button>
            </form>
          </>
        )}
      </section>

      {todayDone.length > 0 ? (
        <section className="panel rise-in">
          <div className="panel-head">
            <h2>Completed today</h2>
            <span className="status">{todayDone.length}</span>
          </div>
          <ul className="simple-list">
            {todayDone.map((s) => (
              <li key={s.id}>
                <span>
                  {s.title} · {s.durationMin}m
                </span>
                <em>
                  {new Date(s.startedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </em>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="focus-empty muted">No completed blocks yet today — start one when you’re ready.</p>
      )}
    </div>
  );
}
