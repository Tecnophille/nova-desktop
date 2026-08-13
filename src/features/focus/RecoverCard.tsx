/** Recap named a pull — close with a limit while it’s fresh. */
export function RecoverCard({
  pull,
  note,
  onLimit,
  onFocus,
  onDismiss,
}: {
  pull: string;
  note: string;
  onLimit: () => void;
  onFocus: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="nudge-layer" role="dialog" aria-modal="true" aria-labelledby="recover-title">
      <div className="nudge-card recover-card">
        <p className="nudge-kicker">Recover → Limit</p>
        <h2 id="recover-title">Lock it in while it’s fresh</h2>
        <p>
          You named {pull}
          {note ? ` · ${note}` : ""}. Recap without a limit is just a diary. A soft limit talks back next time.
        </p>
        <div className="nudge-actions">
          <button type="button" className="btn btn-primary" onClick={onLimit}>
            Set a 45m soft limit
          </button>
          <button type="button" className="btn btn-quiet" onClick={onFocus}>
            Another focus block
          </button>
          <button type="button" className="linkish" onClick={onDismiss}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
