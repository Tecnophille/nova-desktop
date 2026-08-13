import { getStreaks } from "./streaks";
import { loadFocusHistory, loadIntentions } from "./storage";
import { supabase } from "./supabase";

export type BuddyPair = {
  id: string;
  inviterId: string;
  inviteeId: string | null;
  inviteCode: string;
  status: "pending" | "active" | "ended";
  createdAt: string;
  acceptedAt: string | null;
};

export type BuddyCheckIn = {
  id: string;
  pairId: string;
  userId: string;
  weekOf: string;
  note: string;
  stats: {
    streakDays?: number;
    deepWorkShare?: number;
    focusCount?: number;
    commitmentsKept?: string;
  };
  createdAt: string;
};

function makeInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export function weekOfKey(d = new Date()): string {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diff);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, "0");
  const dd = String(monday.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function mapPair(row: {
  id: string;
  inviter_id: string;
  invitee_id: string | null;
  invite_code: string;
  status: BuddyPair["status"];
  created_at: string;
  accepted_at: string | null;
}): BuddyPair {
  return {
    id: row.id,
    inviterId: row.inviter_id,
    inviteeId: row.invitee_id,
    inviteCode: row.invite_code,
    status: row.status,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at,
  };
}

export async function getMyPair(userId: string): Promise<BuddyPair | null> {
  if (!supabase) throw new Error("Supabase isn’t configured.");
  const { data, error } = await supabase
    .from("buddy_pairs")
    .select("id, inviter_id, invitee_id, invite_code, status, created_at, accepted_at")
    .or(`inviter_id.eq.${userId},invitee_id.eq.${userId}`)
    .in("status", ["pending", "active"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapPair(data) : null;
}

export async function createBuddyInvite(userId: string): Promise<BuddyPair> {
  if (!supabase) throw new Error("Supabase isn’t configured.");
  const existing = await getMyPair(userId);
  if (existing) return existing;

  let last = "Could not create invite.";
  for (let i = 0; i < 5; i++) {
    const code = makeInviteCode();
    const { data, error } = await supabase
      .from("buddy_pairs")
      .insert({ inviter_id: userId, invite_code: code, status: "pending" })
      .select("id, inviter_id, invitee_id, invite_code, status, created_at, accepted_at")
      .single();
    if (!error && data) {
      await supabase.from("buddy_share_prefs").upsert({
        user_id: userId,
        pair_id: data.id,
        share_streak: true,
        share_deep_work: true,
        share_focus_count: true,
        share_commitments: true,
      });
      return mapPair(data);
    }
    last = error?.message ?? last;
  }
  throw new Error(last);
}

export async function acceptBuddyInvite(code: string): Promise<BuddyPair> {
  if (!supabase) throw new Error("Supabase isn’t configured.");
  const { data, error } = await supabase.rpc("accept_buddy_invite", {
    p_code: code.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("Invalid or expired invite.");
  return mapPair(row);
}

export async function endBuddyPair(pairId: string): Promise<void> {
  if (!supabase) throw new Error("Supabase isn’t configured.");
  const { error } = await supabase
    .from("buddy_pairs")
    .update({ status: "ended", ended_at: new Date().toISOString() })
    .eq("id", pairId);
  if (error) throw new Error(error.message);
}

export async function partnerName(pair: BuddyPair, myId: string): Promise<string | null> {
  if (!supabase || !pair.inviteeId) return null;
  const { data, error } = await supabase.rpc("buddy_partner_profile", { p_pair_id: pair.id });
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  const name = (row as { full_name?: string | null } | null)?.full_name;
  if (name) return name;
  const partnerId = pair.inviterId === myId ? pair.inviteeId : pair.inviterId;
  return partnerId ? "Your buddy" : null;
}

export async function listCheckIns(pairId: string, weekOf = weekOfKey()): Promise<BuddyCheckIn[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("buddy_check_ins")
    .select("id, pair_id, user_id, week_of, note, stats, created_at")
    .eq("pair_id", pairId)
    .eq("week_of", weekOf);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    pairId: row.pair_id,
    userId: row.user_id,
    weekOf: String(row.week_of).slice(0, 10),
    note: row.note ?? "",
    stats: (row.stats ?? {}) as BuddyCheckIn["stats"],
    createdAt: row.created_at,
  }));
}

export function localBuddyStats(): BuddyCheckIn["stats"] {
  const streaks = getStreaks();
  const history = loadFocusHistory();
  const weekStart = weekOfKey();
  const focusCount = history.filter(
    (s) => s.completed && s.startedAt.slice(0, 10) >= weekStart,
  ).length;
  const intentions = loadIntentions();
  const done = intentions.filter((i) => i.done).length;
  return {
    streakDays: streaks.focusStreakDays,
    focusCount,
    commitmentsKept: `${done}/${intentions.length || 0}`,
  };
}

export async function submitBuddyCheckIn(pairId: string, userId: string, note: string): Promise<void> {
  if (!supabase) throw new Error("Supabase isn’t configured.");
  const { error } = await supabase.from("buddy_check_ins").upsert(
    {
      pair_id: pairId,
      user_id: userId,
      week_of: weekOfKey(),
      note: note.trim().slice(0, 280) || "Still protecting attention this week.",
      stats: localBuddyStats(),
    },
    { onConflict: "pair_id,user_id,week_of" },
  );
  if (error) throw new Error(error.message);
}

export function formatBuddyStats(stats: BuddyCheckIn["stats"]): string {
  const parts: string[] = [];
  if (typeof stats.streakDays === "number") parts.push(`${stats.streakDays}d streak`);
  if (typeof stats.deepWorkShare === "number") parts.push(`${Math.round(stats.deepWorkShare * 100)}% deep`);
  if (typeof stats.focusCount === "number") parts.push(`${stats.focusCount} focus`);
  if (stats.commitmentsKept) parts.push(`${stats.commitmentsKept} notes`);
  return parts.join(" · ") || "No stats yet";
}
