import { useMemo, useState, type FormEvent } from "react";
import {
  APP_PRESETS,
  CATEGORY_PRESETS,
  defaultHardMins,
  isLimitActiveNow,
  limitsForContext,
} from "../../lib/limits";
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
  const usage = useMemo(() => limitsForContext(limits, summary), [limits, summary]);

  function addPreset(
    kind: "app" | "category",
    target: string,
    label: string,
    softDailyMins: number,
  ) {
    if (!isPro && mode === "hard") {
      onAdd({ kind, target, label, softDailyMins, mode: "soft", schedule });
      return;
    }
    if (!isPro && limits.filter((l) => l.enabled).length >= 1 && !limits.some((l) => l.target === target)) {
      // Free: one soft limit — replace if different target by still allowing add hook to dedupe
    }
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
    <div className="limits-layout">
      <header className="mode-head">
        <div>
          <p className="mode-kicker">Limits</p>
          <h1>Boundaries that talk back</h1>
          <p className="mode-sub">
            Soft nudges coach without blocking. Hard boundaries are opt-in high-friction — never shame,
            never silent auto-block on Windows (desktop can’t fully intercept other apps like mobile).
          </p>
        </div>
      </header>

      <section className="desk-panel limits-explain">
        <div className="limits-ladder">
          <div>
            <strong>1 · Soft nudge</strong>
            <span>Heads-up at 80% / 100% / 125% of soft daily</span>
          </div>
          <div>
            <strong>2 · Soft actions</strong>
            <span>Extend 5m · Focus · Talk to Coach · Edit limit</span>
          </div>
          <div>
            <strong>3 · Hard boundary</strong>
            <span>Opt-in · reason + 15m unlock · focus gates distractors</span>
          </div>
        </div>
        <p className="muted">
          Caps: max 3 soft nudges/day · 45m cooldown per level · silent during sleep window.
          {isPro ? " Pro: hard mode unlocked." : " Free: 1 soft limit (hard is Pro)."}
        </p>
      </section>

      <div className="desk-grid">
        <section className="desk-panel">
          <div className="panel-head">
            <h2>Your limits</h2>
            <span className="status">{limits.filter((l) => l.enabled).length} active</span>
          </div>

          <div className="limits-controls">
            <label>
              Soft minutes
              <input value={softMins} onChange={(e) => setSoftMins(e.target.value)} inputMode="numeric" />
            </label>
            <label>
              Mode
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as EnforcementMode)}
                disabled={!isPro && mode === "hard"}
              >
                <option value="soft">Soft nudge</option>
                <option value="hard" disabled={!isPro}>
                  Hard boundary {isPro ? "" : "(Pro)"}
                </option>
                <option value="off">Off</option>
              </select>
            </label>
            <label>
              Schedule
              <select value={schedule} onChange={(e) => setSchedule(e.target.value as LimitSchedule)}>
                <option value="always">Always</option>
                <option value="weekdays">Weekdays</option>
                <option value="evenings">Evenings</option>
              </select>
            </label>
          </div>

          <p className="rail-label">Quick add · categories</p>
          <div className="desk-chips">
            {CATEGORY_PRESETS.map((p) => (
              <button
                key={p.target}
                type="button"
                className="chip"
                onClick={() => addPreset("category", p.target, p.label, p.softDailyMins)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="rail-label" style={{ marginTop: 12 }}>
            Quick add · apps
          </p>
          <div className="desk-chips">
            {APP_PRESETS.map((p) => (
              <button
                key={p.target}
                type="button"
                className="chip"
                onClick={() => addPreset("app", p.target, p.label, p.softDailyMins)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {limits.length === 0 ? (
            <p className="empty">No limits yet — add a browser or entertainment boundary to start the ladder.</p>
          ) : (
            <ul className="desk-list" style={{ marginTop: 16 }}>
              {limits.map((l) => {
                const used = usage.find((u) => u.target === l.label)?.usedMins ?? 0;
                const active = isLimitActiveNow(l.schedule, prefs);
                return (
                  <li key={l.id}>
                    <div className="desk-list-main">
                      <strong>
                        {l.label}{" "}
                        <em className="limit-mode-tag">
                          {l.mode}
                          {!l.enabled ? " · off" : active ? "" : " · schedule idle"}
                        </em>
                      </strong>
                      <span className="muted">
                        Soft {l.softDailyMins}m · Hard {l.hardDailyMins ?? defaultHardMins(l.softDailyMins)}m ·
                        used {used}m today · {l.schedule}
                      </span>
                      <div className="limit-meter" aria-hidden>
                        <i
                          style={{
                            width: `${Math.min(100, Math.round((used / Math.max(1, l.softDailyMins)) * 100))}%`,
                          }}
                        />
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
                            {m}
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
                        {l.enabled ? "Disable" : "Enable"}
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

        <section className="desk-panel">
          <div className="panel-head">
            <h2>Schedule & sleep silence</h2>
          </div>
          <form className="focus-custom" onSubmit={savePrefs} style={{ justifyContent: "stretch" }}>
            <label>
              Work ends (evenings start)
              <input
                value={prefs.workEndTime}
                onChange={(e) => setPrefs({ ...prefs, workEndTime: e.target.value })}
              />
            </label>
            <label>
              Sleep starts (silence nudges)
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
              Save schedule
            </button>
          </form>
          <p className="muted" style={{ marginTop: 12 }}>
            Live today: {formatDuration(summary?.totalMs ?? 0)} tracked
            {summary?.currentApp ? ` · now ${summary.currentApp}` : ""}.
          </p>
        </section>
      </div>
    </div>
  );
}
