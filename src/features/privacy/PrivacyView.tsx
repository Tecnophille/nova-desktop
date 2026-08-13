import { enable as enableAutostart, disable as disableAutostart } from "@tauri-apps/plugin-autostart";
import { useState } from "react";
import type { PrivacySettings } from "../../lib/native";
import { breathEnabled, setBreathEnabled, setSoundEnabled, soundEnabled } from "../../lib/prefs";
import { syncCategoryAggregates } from "../../lib/sync";

function Toggle({
  on,
  onToggle,
  label,
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`toggle ${on ? "on" : ""}`}
      aria-pressed={on}
      aria-label={label}
      onClick={onToggle}
    >
      <span />
    </button>
  );
}

export function PrivacyView({
  privacy,
  onUpdate,
  onNotify,
}: {
  privacy: PrivacySettings | null;
  onUpdate: (
    key: "capture_titles" | "category_sync" | "start_on_login",
    value: boolean,
  ) => Promise<PrivacySettings>;
  onNotify?: (title: string, body: string) => void;
}) {
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncOk, setSyncOk] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(() => soundEnabled());
  const [breathOn, setBreathOn] = useState(() => breathEnabled());

  async function toggle(key: keyof PrivacySettings) {
    if (!privacy) return;
    const map = {
      captureTitles: "capture_titles",
      categorySync: "category_sync",
      startOnLogin: "start_on_login",
    } as const;
    const next = !privacy[key];
    try {
      if (key === "startOnLogin") {
        if (next) await enableAutostart();
        else await disableAutostart();
      }
      await onUpdate(map[key], next);
      if (key === "categorySync" && next) {
        setSyncBusy(true);
        const result = await syncCategoryAggregates();
        setSyncBusy(false);
        setSyncMessage(result.message);
        setSyncOk(result.ok);
        onNotify?.(
          result.ok ? "Synced to Nova cloud" : "Sync didn’t finish",
          result.message,
        );
      }
    } catch (err) {
      onNotify?.(
        "Couldn’t update setting",
        err instanceof Error ? err.message : "Try again",
      );
    }
  }

  async function onSyncNow() {
    setSyncBusy(true);
    const result = await syncCategoryAggregates();
    setSyncBusy(false);
    setSyncMessage(result.message);
    setSyncOk(result.ok);
    onNotify?.(result.ok ? "Synced to Nova cloud" : "Sync didn’t finish", result.message);
  }

  if (!privacy) return <p className="empty">Loading privacy settings…</p>;

  return (
    <div className="privacy-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Privacy</p>
          <h1>What stays on this PC</h1>
          <p className="mode-sub">Capture is local by default. Sync only if you turn it on.</p>
        </div>
      </header>
      <div className="desk-panel">
      <div className="settings-grid">
        <div className="setting-row">
          <div>
            <h3>Capture window titles</h3>
            <p>Off by default. Titles stay on this PC.</p>
          </div>
          <Toggle
            on={privacy.captureTitles}
            label="Capture window titles"
            onToggle={() => void toggle("captureTitles")}
          />
        </div>
        <div className="setting-row">
          <div>
            <h3>Sync category aggregates</h3>
            <p>Categories only — never per-app timelines. Links with Nova mobile.</p>
          </div>
          <Toggle
            on={privacy.categorySync}
            label="Sync category aggregates"
            onToggle={() => void toggle("categorySync")}
          />
        </div>
        <div className="setting-row">
          <div>
            <h3>Start on login</h3>
            <p>Keep the tray agent running after reboot.</p>
          </div>
          <Toggle
            on={privacy.startOnLogin}
            label="Start on login"
            onToggle={() => void toggle("startOnLogin")}
          />
        </div>
        <div className="setting-row">
          <div>
            <h3>Celebration sounds</h3>
            <p>Soft chime when focus or path completes.</p>
          </div>
          <Toggle
            on={soundOn}
            label="Celebration sounds"
            onToggle={() => {
              const next = !soundOn;
              setSoundOn(next);
              setSoundEnabled(next);
              onNotify?.(
                next ? "Sounds on" : "Sounds off",
                next ? "Celebrations will chime softly." : "Celebrations stay silent.",
              );
            }}
          />
        </div>
        <div className="setting-row">
          <div>
            <h3>Breath before focus</h3>
            <p>Three quiet breaths before a block starts.</p>
          </div>
          <Toggle
            on={breathOn}
            label="Breath before focus"
            onToggle={() => {
              const next = !breathOn;
              setBreathOn(next);
              setBreathEnabled(next);
              onNotify?.(next ? "Breath gate on" : "Breath gate off", next ? "Focus starts after a settle." : "Focus starts immediately.");
            }}
          />
        </div>
      </div>
      </div>
      <div className="actions" style={{ marginTop: 16 }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={syncBusy}
          onClick={() => void onSyncNow()}
        >
          {syncBusy ? "Syncing…" : "Sync now"}
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => {
            void (async () => {
              const { systemNotify } = await import("../../lib/systemNotify");
              await systemNotify(
                "Nova system notifications",
                "You’ll get Windows toasts for focus, nudges, and path wins.",
              );
              onNotify?.("System notifications", "Permission requested — check Windows settings if nothing appears.");
            })();
          }}
        >
          Enable system notifications
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => {
            const blob = new Blob(
              [
                JSON.stringify(
                  {
                    exportedAt: new Date().toISOString(),
                    privacy,
                    limits: localStorage.getItem("nova.desktop.limits.v1"),
                    tasks: localStorage.getItem("nova.desktop.tasks.v1"),
                    focus: localStorage.getItem("nova.desktop.focus.v1"),
                    intentions: localStorage.getItem("nova.desktop.intentions.v1"),
                    path: localStorage.getItem("nova.desktop.today_path.v1"),
                  },
                  null,
                  2,
                ),
              ],
              { type: "application/json" },
            );
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `nova-desktop-export-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            onNotify?.("Export ready", "Local Nova data downloaded as JSON.");
          }}
        >
          Export local data
        </button>
        {syncMessage ? (
          <span className={`status ${syncOk ? "ok" : ""}`}>{syncMessage}</span>
        ) : null}
      </div>
    </div>
  );
}
