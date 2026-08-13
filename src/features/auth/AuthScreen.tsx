import { useState, type FormEvent } from "react";
import { magicLinkSchema, signInSchema, signUpSchema } from "../../lib/auth-schemas";
import { isSupabaseConfigured, supabase } from "../../lib/supabase";
import { humanizeAuthError, StatusCallout } from "../status/StatusPage";

type Mode = "signin" | "signup" | "magic";

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!supabase || !isSupabaseConfigured) {
      setError("Supabase is not configured. Check your .env and restart the app.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "signin") {
        const parsed = signInSchema.safeParse({ email, password });
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Invalid form");
          return;
        }
        const { data, error: err } = await supabase.auth.signInWithPassword(parsed.data);
        if (err) {
          setError(err.message);
          return;
        }
        // Welcome is handled centrally once session hydrates (useAuth).
        void data;
      } else if (mode === "signup") {
        const parsed = signUpSchema.safeParse({
          fullName,
          email,
          password,
          confirmPassword,
        });
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Invalid form");
          return;
        }
        const { data, error: err } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: {
            data: { full_name: parsed.data.fullName },
          },
        });
        if (err) {
          setError(err.message);
          return;
        }
        if (data.session?.user) {
          // Welcome fires from useAuth after hydrate — more reliable than racing invoke.
          setInfo("Account created — finishing setup…");
        } else {
          setInfo("Confirm your email, then sign in. We’ll send a welcome note once you’re in.");
          setMode("signin");
        }
      } else {
        const parsed = magicLinkSchema.safeParse({ email });
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Invalid email");
          return;
        }
        const { error: err } = await supabase.auth.signInWithOtp({
          email: parsed.data.email,
          options: { shouldCreateUser: true },
        });
        if (err) setError(err.message);
        else setInfo("Magic link sent — open it on this machine to finish signing in.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-art" aria-hidden>
        <p className="auth-quote">
          Nova watches this PC and tells you the next move.
          <span>Then it does it with you.</span>
        </p>
      </div>

      <div className="auth-panel">
        <div className="mark">
          <div className="mark-word">Nova</div>
          <div className="mark-sub">Watch · Protect · Coach</div>
        </div>

        <div className="auth-tabs" role="tablist">
          {(
            [
              ["signin", "Sign in"],
              ["signup", "Create account"],
              ["magic", "Magic link"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className={mode === id ? "active" : ""}
              onClick={() => {
                setMode(id);
                setError(null);
                setInfo(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <form className="auth-form" onSubmit={(e) => void onSubmit(e)}>
          {mode === "signup" ? (
            <div className="field">
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                required
              />
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="email">Work email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          {mode !== "magic" ? (
            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
              />
            </div>
          ) : null}

          {mode === "signup" ? (
            <div className="field">
              <label htmlFor="confirm">Confirm password</label>
              <input
                id="confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
          ) : null}

          {error ? (
            <StatusCallout
              kind="auth"
              title={humanizeAuthError(error).title}
              body={humanizeAuthError(error).body}
            />
          ) : null}
          {info ? <p className="status ok">{info}</p> : null}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "signin"
                ? "Sign in"
                : mode === "signup"
                  ? "Create account"
                  : "Email me a link"}
          </button>
        </form>

        <p className="auth-fine">
          Same account as Nova mobile. Desktop timelines stay on this PC unless you opt into category
          sync.
        </p>
      </div>
    </div>
  );
}
