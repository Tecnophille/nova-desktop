export type TeachScene = "soft" | "hard" | "focus" | "desk" | "coach" | "day";

const POSTER: Partial<Record<TeachScene, string>> = {
  soft: "/teach/soft.png",
  hard: "/teach/soft.png",
  focus: "/teach/focus.png",
  desk: "/teach/desk.png",
};

/** Looping CSS “GIF” — teaches the product without a wall of text. */
export function TeachLoop({
  scene,
  size = "md",
  caption,
}: {
  scene: TeachScene;
  size?: "sm" | "md" | "lg";
  caption?: string;
}) {
  const poster = POSTER[scene];
  return (
    <figure className={`teach-loop size-${size}`} aria-hidden>
      <div className={`gif-wrap scene-${scene}`}>
        {poster ? <img className="gif-poster" src={poster} alt="" /> : null}
        {scene === "soft" ? <SoftGif /> : null}
        {scene === "hard" ? <HardGif /> : null}
        {scene === "focus" ? <FocusGif /> : null}
        {scene === "desk" ? <DeskGif /> : null}
        {scene === "coach" ? <CoachGif /> : null}
        {scene === "day" ? <DayGif /> : null}
      </div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

function SoftGif() {
  return (
    <div className="gif-stage gif-soft">
      <div className="gif-window">
        <span className="gif-dots" />
        <strong>Chrome</strong>
        <div className="gif-bar">
          <i />
        </div>
        <em>daily minutes</em>
      </div>
      <div className="gif-toast">
        <b>Time for a pause?</b>
        <span>45 / 60 min · still open</span>
        <u>Got it</u>
      </div>
    </div>
  );
}

function HardGif() {
  return (
    <div className="gif-stage gif-hard">
      <div className="gif-window dim">
        <span className="gif-dots" />
        <strong>YouTube</strong>
        <div className="gif-bar over">
          <i />
        </div>
      </div>
      <div className="gif-overlay">
        <b>Type why you need 15 more</b>
        <div className="gif-type">
          I need this for work
          <i />
        </div>
        <u>Unlock</u>
      </div>
    </div>
  );
}

function FocusGif() {
  return (
    <div className="gif-stage gif-focus">
      <div className="gif-ring">
        <svg viewBox="0 0 72 72">
          <circle cx="36" cy="36" r="28" />
          <circle className="gif-ring-prog" cx="36" cy="36" r="28" />
        </svg>
        <span>25:00</span>
      </div>
      <p>One quiet block</p>
    </div>
  );
}

function DeskGif() {
  return (
    <div className="gif-stage gif-desk">
      <div className="gif-row on">
        <i /> Write the brief
        <em>Focus</em>
      </div>
      <div className="gif-row">
        <i /> Inbox later
      </div>
      <div className="gif-row ghost">
        <i /> Add a task…
      </div>
    </div>
  );
}

function CoachGif() {
  return (
    <div className="gif-stage gif-coach">
      <div className="gif-bubble me">What should I do next?</div>
      <div className="gif-bubble nova">Protect the brief for 25 minutes.</div>
    </div>
  );
}

function DayGif() {
  return (
    <div className="gif-stage gif-day">
      <span className="s1">Note</span>
      <span className="s2">Limit</span>
      <span className="s3">Focus</span>
    </div>
  );
}
