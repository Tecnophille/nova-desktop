import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { StatusCallout, StatusPage } from "../status/StatusPage";

type BuddyRow = {
  id: string;
  status: string;
  partner_email?: string | null;
};

/** Buddy accountability — same account graph as mobile when tables exist. */
export function BuddyView({ userId }: { userId: string }) {
  const [rows, setRows] = useState<BuddyRow[]>([]);
  const [invite, setInvite] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (!supabase) {
      setMessage("Supabase not configured.");
      return;
    }
    const { data, error } = await supabase
      .from("accountability_buddies")
      .select("id, status, partner_email")
      .or(`user_id.eq.${userId},buddy_user_id.eq.${userId}`)
      .limit(10);
    if (error) {
      setMessage("Buddy tables not available yet — use mobile invite, or apply buddy migrations.");
      setRows([]);
      return;
    }
    setRows((data as BuddyRow[]) ?? []);
    setMessage(null);
  }

  useEffect(() => {
    void refresh();
  }, [userId]);

  async function sendInvite() {
    if (!supabase || !invite.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("accountability_buddies").insert({
      user_id: userId,
      partner_email: invite.trim().toLowerCase(),
      status: "pending",
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setInvite("");
    setMessage("Invite saved.");
    void refresh();
  }

  async function checkIn() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("buddy_checkins").insert({
      user_id: userId,
      note: "Desktop check-in: still protecting attention today.",
      created_at: new Date().toISOString(),
    });
    setBusy(false);
    setMessage(error ? error.message : "Check-in sent.");
  }

  return (
    <div className="content page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Buddy</p>
          <h1>Someone in your corner</h1>
          <p className="mode-sub">Same account as mobile. Invite, then check in from this desk.</p>
        </div>
      </header>

      <div className="desk-form" style={{ marginBottom: 16 }}>
        <input
          value={invite}
          onChange={(e) => setInvite(e.target.value)}
          placeholder="Partner email"
          aria-label="Partner email"
        />
        <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void sendInvite()}>
          Invite
        </button>
      </div>

      <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void checkIn()}>
        Send today’s check-in
      </button>

      {message && (message.toLowerCase().includes("not available") || message.toLowerCase().includes("not configured")) ? (
        <StatusPage
          kind="cloud"
          layout="panel"
          title="Buddy isn’t on this desk yet"
          body="Invite still works best from mobile. Local focus and limits don’t need a buddy."
          extra={<p className="status-hint">{message}</p>}
        />
      ) : message ? (
        message.toLowerCase().includes("sent") || message.toLowerCase().includes("saved") ? (
          <p className="status ok" style={{ marginTop: 12 }}>
            {message}
          </p>
        ) : (
          <StatusCallout kind="cloud" title={message} />
        )
      ) : null}

      <ul className="desk-list" style={{ marginTop: 16 }}>
        {rows.length === 0 ? (
          <li>
            <div className="desk-list-main">
              <strong>No buddies yet</strong>
              <span className="muted">Invite someone or accept from mobile.</span>
            </div>
          </li>
        ) : (
          rows.map((r) => (
            <li key={r.id}>
              <div className="desk-list-main">
                <strong>{r.partner_email ?? "Buddy"}</strong>
                <span className="muted">{r.status}</span>
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
