import { voiceLabel } from "../../lib/personality";

const SHORTCUTS = [
  ["Ctrl+K", "Command palette"],
  ["Ctrl+Shift+F", "Start 25m focus"],
  ["Ctrl+Shift+M", "Quick moment"],
];

export function AccountView({
  name,
  email,
  isPro,
  personality,
  onSync,
  onSignOut,
  onOpenVoice,
  onOpenPro,
}: {
  name: string | null;
  email: string;
  isPro: boolean;
  personality?: string | null;
  onSync: () => void;
  onSignOut: () => void;
  onOpenVoice: () => void;
  onOpenPro: () => void;
}) {
  const initial = (name ?? email ?? "N").trim().charAt(0).toUpperCase();

  return (
    <div className="account-layout page-enter">
      <section className="desk-panel account-card">
        <div className="account-ident">
          <span className="account-avatar" aria-hidden>
            {initial}
          </span>
          <div>
            <h2>{name?.trim() || "Nova member"}</h2>
            <p>{email}</p>
            <div className="desk-chips" style={{ marginTop: 8 }}>
              <button type="button" className={`chip ${isPro ? "on" : ""}`} onClick={onOpenPro}>
                {isPro ? "Pro" : "Free"}
              </button>
              <button type="button" className="chip" onClick={onOpenVoice}>
                Voice · {voiceLabel(personality)}
              </button>
            </div>
          </div>
        </div>
        <p className="muted">Same account as Nova mobile. Timelines stay on this PC unless you sync.</p>
        <div className="account-actions">
          <button type="button" className="btn btn-primary" onClick={onSync}>
            Sync today
          </button>
          <button type="button" className="btn btn-quiet" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </section>

      <section className="desk-panel">
        <div className="panel-head">
          <h2>Shortcuts</h2>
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
