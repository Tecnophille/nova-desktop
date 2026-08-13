import { useMemo, useState, type FormEvent } from "react";
import {
  APP_PRESETS,
  CATEGORY_PRESETS,
  isLimitActiveNow,
  limitsForContext,
} from "../../lib/limits";
import { suggestTodayLimits } from "../../lib/protect";
import type { TodaySummary } from "../../lib/native";
import {
  loadSchedulePrefs,
  saveSchedulePrefs,
  type AppLimit,
  type EnforcementMode,
  type LimitSchedule,
  type SchedulePrefs,
} from "../../lib/storage";
import { formatDuration } from "../../lib/native";
import { TeachLoop } from "../delight/TeachLoop";

const MODE_LABEL: Record<EnforcementMode, string> = {
  soft: "Remind me",
  hard: "Extra friction",
  off: "Off",
};

export function LimitsView({
  limits,
  summary,
  isPro,
  onAdd,
  onUpdate,
  onRemove,
}: {
  limits: AppLimit[];
  summary: TodaySummary | null;
  isPro: boolean;
  onAdd: (input: {
    kind: "app" | "category";
    target: string;
    label: string;
    softDailyMins: number;
    mode?: EnforcementMode;
    schedule?: LimitSchedule;
  }) => void;
  onUpdate: (id: string, patch: Partial<AppLimit>) => void;
  onRemove: (id: string) => void;
}) {
  const [prefs, setPrefs] = useState<SchedulePrefs>(() => loadSchedulePrefs());
  const [softMins, setSoftMins] = useState("60");
  const [mode, setMode] = useState<EnforcementMode>("soft");
  const [schedule, setSchedule] = useState<LimitSchedule>("always");
  const [preview, setPreview] = useState<"soft" | "hard">("soft");
  const usage = useMemo(() => limitsForContext(limits, summary), [limits, summary]);
  const suggested = useMemo(() => suggestTodayLimits(summary, limits), [summary, limits]);

  function addPreset(
    kind: "app" | "category",
    target: string,
    label: string,
    softDailyMins: number,
  ) {
    onAdd({
      kind,
      target,
      label,
      softDailyMins: Number(softMins) || softDailyMins,
      mode: isPro ? mode : "soft",
      schedule,
    });
  }

  function savePrefs(e: FormEvent) {
    e.preventDefault();
    saveSchedulePrefs(prefs);
  }

  return (
    <div className="limits-layout page-enter">
      <header className="mode-head">
        <div>
          <p className="mode-kicker">Limits</p>
          <h1>Nova taps you. Apps stay open.</h1>
          <p className="mode-sub">
            Watch the loop, then set one reminder. Nothing is blocked on Windows.
          </p>
        </div>
      </header>

      <section className="teach-hero rise-in">
        <TeachLoop
          scene={preview}
          size="lg"
          caption={
            preview === "soft"
              ? "Soft: a reminder pops up. You stay in control."
              : "Hard (Pro): type a reason for 15 more minutes."
          }
        />
        <div className="limit-compare">
          <button
            type="button"
            className={`compare-card ${preview === "soft" ? "on" : ""}`}
            onClick={() => {
              setPreview("soft");
              setMode("soft");
            }}
          >
            <strong>Soft reminder</strong>
            <span>A tap. App stays open. Free.</span>
          </button>
          <button
            type="button"
            className={`compare-card ${preview === "hard" ? "on" : ""}`}
            disabled={!isPro}
            onClick={() => {
              if (!isPro) return;
              setPreview("hard");
              setMode("hard");
            }}
          >
            <strong>Hard {isPro ? "" : "(Pro)"}</strong>
            <span>{isPro ? "Extra friction — not a lock." : "Unlock with Pro."}</span>
          </button>
        </div>
      </section>

      <section className="desk-panel set-one rise-in">
        <div className="panel-head">
          <h2>Set one reminder</h2>
          <span className="status">{Number(softMins) || 60}m / day</span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          One tap. Nova will remind you when that app (or category) runs long today.
        </p>

        {suggested.length > 0 ? (
          <div className="suggested-limits">
            <p className="rail-label">Already used 8+ min today</p>
            <div className="desk-chips big">
              {suggested.map((s) => (
                <button
                  key={`${s.kind}-${s.target}`}
                  type="button"
                  className="chip pressable"
                  onClick={() => addPreset(s.kind, s.target, s.label, Number(softMins) || s.softDailyMins)}
                >
                  Remind me about {s.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <p className="rail-label">{suggested.length ? "Or pick a common one" : "Pick a common one"}</p>
        <div className="desk-chips big">
          {CATEGORY_PRESETS.map((p) => (
            <button
              key={p.target}
              type="button"
              className="chip pressable"
              onClick={() => addPreset("category", p.target, p.label, p.softDailyMins)}
            >
              {p.label}
            </button>
          ))}
          {APP_PRESETS.map((p) => (
            <button
              key={p.target}
              type="button"
              className="chip pressable"
              onClick={() => addPreset("app", p.target, p.label, p.softDailyMins)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <details className="more-box">
          <summary>Change minutes or when it applies</summary>
          <div className="limits-controls">
            <label>
              Daily minutes
              <input value={softMins} onChange={(e) => setSoftMins(e.target.value)} inputMode="numeric" />
            </label>
            <label>
              Kind
              <select
                value={mode}
                onChange={(e) => {
                  const next = e.target.value as EnforcementMode;
                  setMode(next);
                  if (next === "hard") setPreview("hard");
                  if (next === "soft") setPreview("soft");
                }}
              >
                <option value="soft">Soft reminder</option>
                <option value="hard" disabled={!isPro}>
                  Hard {isPro ? "" : "(Pro)"}
                </option>
                <option value="off">Off</option>
              </select>
            </label>
            <label>
              When
              <select value={schedule} onChange={(e) => setSchedule(e.target.value as LimitSchedule)}>
                <option value="always">All day</option>
                <option value="weekdays">Weekdays</option>
                <option value="evenings">Evenings only</option>
              </select>
            </label>
          </div>
        </details>
      </section>

      <section className="desk-panel rise-in">
        <div className="panel-head">
          <h2>Your reminders</h2>
          <span className="status">{limits.filter((l) => l.enabled).length} on</span>
        </div>

        {limits.length === 0 ? (
          <div className="empty-teach">
            <TeachLoop scene="soft" size="sm" />
            <p className="empty">None yet — tap a chip above. You’ll see a reminder, not a lock.</p>
          </div>
        ) : (
          <ul className="desk-list limit-cards">
            {limits.map((l) => {
              const used = usage.find((u) => u.target === l.label)?.usedMins ?? 0;
              const active = isLimitActiveNow(l.schedule, prefs);
              const pct = Math.min(100, Math.round((used / Math.max(1, l.softDailyMins)) * 100));
              return (
                <li key={l.id} className="rise-in">
                  <div className="desk-list-main">
                    <strong>
                      {l.label}{" "}
                      <em className="limit-mode-tag">
                        {MODE_LABEL[l.mode]}
                        {!l.enabled ? " · off" : active ? "" : " · not this hour"}
                      </em>
                    </strong>
                    <span className="muted">
                      {used}m of {l.softDailyMins}m today
                      {l.schedule !== "always" ? ` · ${l.schedule}` : ""}
                    </span>
                    <div className="limit-meter" aria-hidden>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <div className="desk-chips">
                      {(["soft", "hard", "off"] as EnforcementMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`chip ${l.mode === m ? "on" : ""}`}
                          disabled={m === "hard" && !isPro}
                          onClick={() => onUpdate(l.id, { mode: m, enabled: m !== "off" })}
                        >
                          {MODE_LABEL[m]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="desk-list-side">
                    <button
                      type="button"
                      className="btn btn-quiet btn-small"
                      onClick={() => onUpdate(l.id, { enabled: !l.enabled })}
                    >
                      {l.enabled ? "Pause" : "Resume"}
                    </button>
                    <button type="button" className="linkish" onClick={() => onRemove(l.id)}>
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className="desk-panel more-box rise-in">
        <summary>Sleep silence — no reminders overnight</summary>
        <p className="muted">
          Live today: {formatDuration(summary?.totalMs ?? 0)}
          {summary?.currentApp ? ` · now ${summary.currentApp}` : ""}.
        </p>
        <form className="focus-custom" onSubmit={savePrefs} style={{ justifyContent: "stretch" }}>
          <label>
            Work ends
            <input
              value={prefs.workEndTime}
              onChange={(e) => setPrefs({ ...prefs, workEndTime: e.target.value })}
            />
          </label>
          <label>
            Sleep starts
            <input
              value={prefs.sleepStartTime}
              onChange={(e) => setPrefs({ ...prefs, sleepStartTime: e.target.value })}
            />
          </label>
          <label>
            Sleep ends
            <input
              value={prefs.sleepEndTime}
              onChange={(e) => setPrefs({ ...prefs, sleepEndTime: e.target.value })}
            />
          </label>
          <button type="submit" className="btn btn-primary">
            Save quiet hours
          </button>
        </form>
      </details>
    </div>
  );
}
