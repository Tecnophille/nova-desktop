import type { ReactNode } from "react";

export type StatusKind =
  | "boot"
  | "crash"
  | "config"
  | "offline"
  | "lost"
  | "capture"
  | "cloud"
  | "auth";

export type StatusAction = {
  label: string;
  onClick: () => void;
  kind?: "primary" | "quiet";
};

const COPY: Record<
  StatusKind,
  { kicker: string; title: string; body: string; poster?: string }
> = {
  boot: {
    kicker: "Nova",
    title: "Waking the desk",
    body: "A moment — then Now, Focus, and Limits are ready.",
  },
  crash: {
    kicker: "This screen tripped",
    title: "Nothing on this PC was lost",
    body: "Limits, desk, and focus stay on this machine. Try again, or reload the shell.",
    poster: "/status/crash.png",
  },
  config: {
    kicker: "Setup",
    title: "Cloud isn’t hooked up yet",
    body: "Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env, then restart Nova. Capture can still run locally after that.",
  },
  offline: {
    kicker: "Offline",
    title: "The desk still works",
    body: "Focus, limits, and tasks stay here. Chat, brief, and sync wait for a connection.",
    poster: "/status/offline.png",
  },
  lost: {
    kicker: "Not here",
    title: "This page doesn’t exist",
    body: "Now is home — that’s where today’s next step lives.",
    poster: "/status/lost.png",
  },
  capture: {
    kicker: "Listener",
    title: "Can’t see this PC right now",
    body: "The foreground sampler didn’t start. Retry, or keep using Focus and Desk without live totals.",
  },
  cloud: {
    kicker: "Cloud",
    title: "Nova cloud didn’t answer",
    body: "Everything local still works. Try again when you’re ready — no need to rush.",
  },
  auth: {
    kicker: "Sign in",
    title: "Couldn’t get you in",
    body: "Check the note below, then try once more.",
  },
};

/** Full-screen or in-page status — glanceable, one next action. */
export function StatusPage({
  kind,
  title,
  body,
  detail,
  layout = "full",
  actions = [],
  extra,
}: {
  kind: StatusKind;
  title?: string;
  body?: string;
  detail?: string | null;
  layout?: "full" | "panel";
  actions?: StatusAction[];
  extra?: ReactNode;
}) {
  const copy = COPY[kind];
  return (
    <div className={`status-page ${layout} kind-${kind} page-enter`}>
      <div className="status-card">
        <StatusGif kind={kind} poster={copy.poster} />
        <p className="status-kicker">{copy.kicker}</p>
        <h1>{title ?? copy.title}</h1>
        <p className="status-body">{body ?? copy.body}</p>
        {detail ? (
          <details className="status-detail">
            <summary>Technical note</summary>
            <p>{detail}</p>
          </details>
        ) : null}
        {extra}
        {actions.length > 0 ? (
          <div className="status-actions">
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                className={`btn ${a.kind === "quiet" ? "btn-quiet" : "btn-primary"}`}
                onClick={a.onClick}
              >
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Compact inline error — auth, buddy, forms. */
export function StatusCallout({
  kind = "cloud",
  title,
  body,
}: {
  kind?: StatusKind;
  title: string;
  body?: string;
}) {
  return (
    <div className={`status-callout kind-${kind}`} role="alert">
      <strong>{title}</strong>
      {body ? <span>{body}</span> : null}
    </div>
  );
}

export function humanizeAuthError(raw: string): { title: string; body: string } {
  const s = raw.toLowerCase();
  if (s.includes("invalid login") || s.includes("invalid credentials") || s.includes("wrong password")) {
    return { title: "That sign-in didn’t match", body: "Check email and password, or use a magic link." };
  }
  if (s.includes("confirm") || s.includes("not confirmed")) {
    return { title: "Confirm your email first", body: "Open the Nova message, then sign in here." };
  }
  if (s.includes("already registered") || s.includes("already been registered") || s.includes("already exists")) {
    return { title: "This email already has an account", body: "Sign in instead — same account as mobile." };
  }
  if (s.includes("rate") || s.includes("too many")) {
    return { title: "Slow down a moment", body: "Too many tries. Wait a minute, then try again." };
  }
  if (s.includes("network") || s.includes("fetch") || s.includes("failed to fetch")) {
    return { title: "Can’t reach Nova cloud", body: "Check your connection, then try again." };
  }
  if (s.includes("supabase") || s.includes(".env") || s.includes("not configured")) {
    return { title: "Cloud isn’t set up yet", body: "Add the two VITE_SUPABASE keys to .env, then restart." };
  }
  if (s.includes("invalid email") || s.includes("valid email")) {
    return { title: "That doesn’t look like an email", body: "Use the address you use on Nova mobile." };
  }
  return { title: "Couldn’t finish that", body: raw };
}

function StatusGif({ kind, poster }: { kind: StatusKind; poster?: string }) {
  return (
    <div className={`status-gif kind-${kind}`} aria-hidden>
      {poster ? <img className="status-poster" src={poster} alt="" /> : null}
      {kind === "boot" ? <span className="sg-orb idle-pulse" /> : null}
      {kind === "crash" ? (
        <div className="sg-ring-break">
          <i />
          <i />
        </div>
      ) : null}
      {kind === "offline" ? (
        <div className="sg-waves">
          <i />
          <i />
          <i />
        </div>
      ) : null}
      {kind === "config" ? (
        <div className="sg-keys">
          <span />
          <span />
        </div>
      ) : null}
      {kind === "lost" ? (
        <div className="sg-dots">
          <b />
          <b className="miss" />
          <b />
        </div>
      ) : null}
      {kind === "capture" ? <div className="sg-ear" /> : null}
      {kind === "cloud" || kind === "auth" ? <div className="sg-cloud" /> : null}
    </div>
  );
}
