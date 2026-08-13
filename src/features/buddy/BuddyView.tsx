import { useEffect, useState } from "react";
import {
  acceptBuddyInvite,
  createBuddyInvite,
  endBuddyPair,
  formatBuddyStats,
  getMyPair,
  listCheckIns,
  partnerName,
  submitBuddyCheckIn,
  type BuddyCheckIn,
  type BuddyPair,
} from "../../lib/buddy";
import { supabase } from "../../lib/supabase";
import { StatusCallout, StatusPage } from "../status/StatusPage";

export function BuddyView({ userId }: { userId: string }) {
  const [pair, setPair] = useState<BuddyPair | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [mine, setMine] = useState<BuddyCheckIn | null>(null);
  const [theirs, setTheirs] = useState<BuddyCheckIn | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    if (!supabase) {
      setError("Supabase isn’t configured.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const next = await getMyPair(userId);
      setPair(next);
      if (next?.status === "active") {
        const [partner, checkIns] = await Promise.all([
          partnerName(next, userId),
          listCheckIns(next.id),
        ]);
        setName(partner);
        setMine(checkIns.find((c) => c.userId === userId) ?? null);
        setTheirs(checkIns.find((c) => c.userId !== userId) ?? null);
      } else {
        setName(null);
        setMine(null);
        setTheirs(null);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Buddy isn’t available.");
      setPair(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [userId]);

  async function onCreate() {
    setBusy(true);
    setMessage(null);
    try {
      const next = await createBuddyInvite(userId);
      setPair(next);
      setMessage("Invite code ready — send it to your buddy.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t create invite.");
    } finally {
      setBusy(false);
    }
  }

  async function onAccept() {
    if (!codeInput.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      await acceptBuddyInvite(codeInput);
      setCodeInput("");
      setMessage("You’re paired.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t accept invite.");
    } finally {
      setBusy(false);
    }
  }

  async function onCheckIn() {
    if (!pair) return;
    setBusy(true);
    try {
      await submitBuddyCheckIn(pair.id, userId, note);
      setNote("");
      setMessage("Check-in sent.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t check in.");
    } finally {
      setBusy(false);
    }
  }

  async function onCopy() {
    if (!pair?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(pair.inviteCode);
      setMessage("Code copied.");
    } catch {
      setMessage(pair.inviteCode);
    }
  }

  async function onEnd() {
    if (!pair) return;
    setBusy(true);
    try {
      await endBuddyPair(pair.id);
      setPair(null);
      setMessage("Pair ended.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t end pair.");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) {
    return (
      <StatusPage
        kind="cloud"
        layout="panel"
        title="Buddy needs an account"
        body="Sign in to invite someone. Focus and limits on this PC don’t need a buddy."
      />
    );
  }

  return (
    <div className="content page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Buddy</p>
          <h1>Someone in your corner</h1>
          <p className="mode-sub">One pair. Share a code — not your timeline.</p>
        </div>
      </header>

      {loading ? <p className="muted">Loading…</p> : null}

      {error ? <StatusCallout kind="cloud" title={error} /> : null}
      {message ? <p className="status ok">{message}</p> : null}

      {!loading && !pair ? (
        <div className="desk-panel">
          <p>Create a code, or enter one from Nova mobile.</p>
          <div className="now-cta" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void onCreate()}>
              {busy ? "Creating…" : "Create invite code"}
            </button>
          </div>
          <div className="desk-form" style={{ marginTop: 16 }}>
            <input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter code"
              aria-label="Buddy invite code"
              maxLength={8}
            />
            <button type="button" className="btn btn-quiet btn-small" disabled={busy || !codeInput.trim()} onClick={() => void onAccept()}>
              Join
            </button>
          </div>
        </div>
      ) : null}

      {pair?.status === "pending" && pair.inviterId === userId ? (
        <div className="desk-panel">
          <p className="rail-label">Waiting for them</p>
          <p className="buddy-code" aria-label="Invite code">
            {pair.inviteCode}
          </p>
          <p className="muted">They enter this code in Nova (desktop or mobile).</p>
          <div className="now-cta">
            <button type="button" className="btn btn-primary" onClick={() => void onCopy()}>
              Copy code
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void onEnd()}>
              Cancel invite
            </button>
          </div>
        </div>
      ) : null}

      {pair?.status === "pending" && pair.inviterId !== userId ? (
        <p className="muted">Invite pending… refresh after they create a code.</p>
      ) : null}

      {pair?.status === "active" ? (
        <div className="desk-panel">
          <p className="rail-label">This week</p>
          <h2 style={{ margin: "4px 0 8px" }}>{name ?? "Your buddy"}</h2>
          <p className="muted">
            You: {mine ? formatBuddyStats(mine.stats) : "no check-in yet"}
            {mine?.note ? ` · “${mine.note}”` : ""}
          </p>
          <p className="muted">
            Them: {theirs ? formatBuddyStats(theirs.stats) : "waiting"}
            {theirs?.note ? ` · “${theirs.note}”` : ""}
          </p>
          <textarea
            className="recap-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="One sentence for this week…"
            style={{ marginTop: 12 }}
          />
          <div className="now-cta">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void onCheckIn()}>
              {mine ? "Update check-in" : "Send check-in"}
            </button>
            <button type="button" className="linkish" disabled={busy} onClick={() => void onEnd()}>
              End pair
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
