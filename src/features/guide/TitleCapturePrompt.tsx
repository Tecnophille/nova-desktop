/** One-time Watch prompt: titles tell YouTube from Docs. */

export function TitleCapturePrompt({
  onEnable,
  onDismiss,
}: {
  onEnable: () => void;
  onDismiss: () => void;
}) {
  return (
    <aside className="how-card title-prompt" aria-label="Capture window titles">
      <div className="how-card-head">
        <p className="rail-label">Watch can see more</p>
        <button type="button" className="linkish" onClick={onDismiss}>
          Not now
        </button>
      </div>
      <p className="how-one-liner">
        Chrome is one bucket. Titles tell YouTube from Google Docs. They stay on this PC.
      </p>
      <div className="now-cta">
        <button type="button" className="btn btn-primary btn-small" onClick={onEnable}>
          Capture titles
        </button>
      </div>
    </aside>
  );
}
