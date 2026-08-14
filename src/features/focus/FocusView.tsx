import { useEffect, useState, type FormEvent } from "react";
import { ProgressRing } from "../../components/ProgressRing";
import { isLikelyDistractor } from "../../lib/protect";
import type { FocusSession } from "../../lib/storage";
import { TeachLoop } from "../delight/TeachLoop";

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
  currentApp,
  protecting,
  apps = [],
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
  currentApp?: string | null;
  protecting?: string | null;
  apps?: string[];
  onStart: (mins: number, title?: string, lockApp?: string | null) => void;
  onStop: (completed: boolean) => void;
  onTogglePause: () => void;
  onAddMinutes: (mins: number) => void;
  onRename: (title: string) => void;
}) {
  const [customMin, setCustomMin] = useState("25");
  const [title, setTitle] = useState(protecting || "Focus block");
  const [picked, setPicked] = useState<number | null>(null);
  const [lockApp, setLockApp] = useState("");

  useEffect(() => {
    if (!active && protecting) setTitle(protecting);
  }, [protecting, active]);
  const previewMins = picked ?? Math.min(180, Math.max(1, Number(customMin) || 25));
  const pulling = Boolean(active && currentApp && isLikelyDistractor(currentApp));
  const stayOptions = Array.from(
    new Set(
      [currentApp, ...apps]
        .map((n) => n?.trim())
        .filter((n): n is string => Boolean(n)),
    ),
  );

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
    onStart(mins, title.trim() || "Focus block", lockApp || null);
  }

  return (
    <div className="focus-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Focus</p>
          <h1>{active ? (paused ? "Paused" : "In a quiet block") : "Quiet time"}</h1>
          <p className="mode-sub">
            {active
              ? active.lockApp
                ? `Stay on ${active.lockApp}. Other browsers, chat, and entertainment are paused until this block ends.`
                : "Stay with the ring. Pause, add time, or complete when you’re done."
              : protecting
                ? `Protect “${protecting}” — pick how long. Optionally stay on one app; other pulls pause.`
                : "Protect a stretch. Stay on one app and Nova pauses other pulls for that time."}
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
          <div className="focus-clock idle-pulse">
            {String(previewMins).padStart(2, "0")}:00
          </div>
        )}
        {!active ? (
          <div className="focus-idle-teach">
            <TeachLoop scene="focus" size="sm" caption="Recap → recover → limit. That’s the signature." />
            <p className="hint">Choose how long</p>
          </div>
        ) : null}
        {active && currentApp ? (
          <p className={`focus-fg ${pulling ? "warn" : ""}`}>
            Foreground · <em>{currentApp}</em>
            {pulling ? " — this looks like a pull. Pause if you need to reset." : ""}
          </p>
        ) : null}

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
                  onClick={() => onStart(p.mins, p.label, lockApp || null)}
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
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Write the brief"
                />
              </label>
              <label>
                Stay on this app
                <select value={lockApp} onChange={(e) => setLockApp(e.target.value)}>
                  <option value="">Don’t pause other apps</option>
                  {stayOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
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
