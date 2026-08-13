/** After a recap names a pull — close the loop with a limit or another block. */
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
        <p className="nudge-kicker">Recover</p>
        <h2 id="recover-title">You named the pull</h2>
        <p>
          {pull}
          {note ? ` · ${note}` : ""}. A soft limit talks back next time — no shame, just a boundary.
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
