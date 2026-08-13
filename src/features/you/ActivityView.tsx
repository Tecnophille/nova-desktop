import { useEffect, useState } from "react";
import { loadLedger, type LedgerEntry } from "../../lib/ledger";

const SHORTCUTS = [
  ["Ctrl+K", "Command palette"],
  ["Ctrl+Shift+F", "Start 25m focus"],
  ["Ctrl+Shift+M", "Quick moment"],
  ["Ctrl+Shift+D", "Open Desk"],
  ["Ctrl+Shift+N", "Open Watch"],
  ["Esc", "Close overlay / back to Now"],
];

function line(e: LedgerEntry): string {
  if (e.kind === "nudge") return `${e.label}: ${e.response ?? "shown"}`;
  if (e.kind === "recap") return e.note ?? e.label;
  return `recovered from ${e.label}`;
}

export function ActivityView() {
  const [items, setItems] = useState<LedgerEntry[]>(() => loadLedger());

  useEffect(() => {
    const id = window.setInterval(() => setItems(loadLedger()), 4000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="activity-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Activity</p>
          <h1>What you did after nudges</h1>
          <p className="mode-sub">Recap → recover → limit. Coach already reads this loop.</p>
        </div>
      </header>
      <section className="desk-panel">
        <div className="panel-head">
          <h2>Recent loop</h2>
          <span className="status">{items.length}</span>
        </div>
        {items.length === 0 ? (
          <p className="muted">Nudges, recaps, and recoveries will land here — Coach already reads them.</p>
        ) : (
          <ul className="activity-list">
            {items.slice(0, 12).map((e) => (
              <li key={e.id}>
                <em>
                  {new Date(e.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </em>
                <span>{line(e)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="desk-panel">
        <div className="panel-head">
          <h2>Keyboard</h2>
        </div>
        <ul className="shortcut-list">
          {SHORTCUTS.map(([keys, label]) => (
            <li key={keys}>
              <kbd>{keys}</kbd>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
