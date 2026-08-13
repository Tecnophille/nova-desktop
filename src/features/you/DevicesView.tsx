import { useEffect, useMemo, useState } from "react";
import {
  fetchCloudSummaries,
  fetchLinkedDevices,
  formatDuration,
  formatSeen,
  sourceLabel,
  weekFromSummaries,
  type CloudDaySummary,
  type LinkedDevice,
} from "../../lib/devices";
import { formatDuration as fmtLocal, type TodaySummary, type WeekDay } from "../../lib/native";
import { syncCategoryAggregates } from "../../lib/sync";

export function DevicesView({
  userId,
  isPro,
  localSummary,
  localWeek,
  linkOn,
  onToggleLink,
  onNeedPro,
}: {
  userId: string;
  isPro: boolean;
  localSummary: TodaySummary | null;
  localWeek: WeekDay[];
  linkOn: boolean;
  onToggleLink: (next: boolean) => Promise<void>;
  onNeedPro: () => void;
}) {
  const [devices, setDevices] = useState<LinkedDevice[]>([]);
  const [summaries, setSummaries] = useState<CloudDaySummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    try {
      const [list, rows] = await Promise.all([
        fetchLinkedDevices(userId, localSummary, isPro),
        isPro ? fetchCloudSummaries(userId) : Promise.resolve([] as CloudDaySummary[]),
      ]);
      setDevices(list);
      setSummaries(rows);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn’t load devices.");
    }
  }

  useEffect(() => {
    void refresh();
  }, [userId, isPro, linkOn, localSummary?.totalMs]);

  const selectedDevice = devices.find((d) => d.key === selected) ?? null;
  const detailWeek = useMemo(() => {
    if (!selectedDevice) return [];
    if (selectedDevice.thisPc && !linkOn) return localWeek;
    return weekFromSummaries(summaries, selectedDevice.source);
  }, [selectedDevice, linkOn, localWeek, summaries]);
  const detailToday = selectedDevice
    ? summaries.find((s) => s.source === selectedDevice.source && s.dateKey === todayKey())
    : null;

  async function toggleLink() {
    if (!isPro) {
      onNeedPro();
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const next = !linkOn;
      await onToggleLink(next);
      if (next) {
        const result = await syncCategoryAggregates();
        setMessage(result.message);
      } else {
        setMessage("This PC stays local again. Other devices are unchanged.");
      }
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn’t update linking.");
    } finally {
      setBusy(false);
    }
  }

  if (selectedDevice) {
    const cats = Object.entries(detailToday?.categoryBreakdown ?? {}).sort((a, b) => b[1] - a[1]);
    return (
      <div className="devices-layout page-enter">
        <header className="mode-head compact">
          <div>
            <p className="mode-kicker">Device</p>
            <h1>{selectedDevice.label}</h1>
            <p className="mode-sub">
              {sourceLabel(selectedDevice.source)} · {formatSeen(selectedDevice.lastSeenAt)}
            </p>
          </div>
          <button type="button" className="btn btn-quiet btn-small" onClick={() => setSelected(null)}>
            All devices
          </button>
        </header>

        <div className="rail-metrics" style={{ marginBottom: 16 }}>
          <div>
            <strong>{formatDuration(selectedDevice.todayMs)}</strong>
            <span>Today</span>
          </div>
          <div>
            <strong>{formatDuration(selectedDevice.todayFocusMs)}</strong>
            <span>Deep work</span>
          </div>
        </div>

        <div className="week-bars tall" aria-label="Week on this device">
          {detailWeek.map((d) => {
            const max = Math.max(1, ...detailWeek.map((x) => x.totalMs));
            return (
              <div key={d.dateKey} className="week-col" title={d.weekday}>
                <div className="week-bar-track">
                  <i style={{ height: `${Math.max(4, (d.totalMs / max) * 100)}%` }} />
                </div>
                <span>{(d.weekday ?? "??").slice(0, 2)}</span>
              </div>
            );
          })}
        </div>

        {cats.length > 0 ? (
          <ul className="desk-list" style={{ marginTop: 16 }}>
            {cats.slice(0, 6).map(([cat, ms]) => (
              <li key={cat}>
                <div className="desk-list-main">
                  <strong>{cat.replace(/_/g, " ")}</strong>
                  <span className="muted">{formatDuration(ms)}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" style={{ marginTop: 16 }}>
            {selectedDevice.thisPc
              ? "Local day only — link this PC to share category totals with your account."
              : "No cloud day for this device yet."}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="devices-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Devices</p>
          <h1>This PC, then the rest</h1>
          <p className="mode-sub">
            Desktop works alone. Pro links phone and other computers so you can open each one here.
          </p>
        </div>
      </header>

      <section className="desk-panel">
        <div className="setting-row" style={{ borderTop: "none", paddingTop: 0 }}>
          <div>
            <h3>Link this PC</h3>
            <p>
              {isPro
                ? "Share category totals (not app timelines) with your Nova account."
                : "Free stays on this machine. Unlock Pro to see phone + other desks."}
            </p>
          </div>
          <button
            type="button"
            className={`toggle ${linkOn && isPro ? "on" : ""}`}
            aria-pressed={linkOn && isPro}
            aria-label="Link this PC"
            disabled={busy}
            onClick={() => void toggleLink()}
          >
            <span />
          </button>
        </div>
        {isPro ? (
          <button
            type="button"
            className="btn btn-quiet btn-small"
            disabled={busy || !linkOn}
            onClick={() => void syncCategoryAggregates().then((r) => setMessage(r.message))}
          >
            Sync today
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-small" onClick={onNeedPro}>
            Unlock Pro to link devices
          </button>
        )}
        {message ? <p className="status" style={{ marginTop: 10 }}>{message}</p> : null}
      </section>

      <ul className="desk-list" style={{ marginTop: 16 }}>
        {devices.map((d) => (
          <li key={d.key}>
            <button type="button" className="device-row" onClick={() => setSelected(d.key)}>
              <div className="desk-list-main">
                <strong>
                  {d.label}
                  {d.thisPc ? " · this desk" : ""}
                </strong>
                <span className="muted">
                  {fmtLocal(d.todayMs)} today
                  {d.thisPc && !linkOn ? " · local only" : ` · ${formatSeen(d.lastSeenAt)}`}
                </span>
              </div>
              <span className="muted">Open</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
