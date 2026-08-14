import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ActiveNudge, AppLimit, NudgeRuntime, SchedulePrefs } from "./storage";

export type NudgeSnapshot = {
  limits: AppLimit[];
  prefs: SchedulePrefs;
  focusActive: boolean;
  focusLockApp?: string | null;
  runtime: NudgeRuntime;
};

export type NudgeHitPayload = {
  nudge: ActiveNudge;
  runtime: NudgeRuntime;
};

export async function syncNudgeSnapshot(snapshot: NudgeSnapshot): Promise<void> {
  try {
    await invoke("set_nudge_snapshot", { snapshot });
  } catch (err) {
    console.warn("syncNudgeSnapshot failed", err);
  }
}

export async function fetchNudgeRuntime(): Promise<NudgeRuntime | null> {
  try {
    return await invoke<NudgeRuntime>("get_nudge_runtime");
  } catch {
    return null;
  }
}

export async function agentUnlockHard(limitId: string): Promise<NudgeRuntime | null> {
  try {
    return await invoke<NudgeRuntime>("nudge_unlock_hard", { limitId });
  } catch (err) {
    console.warn("agentUnlockHard failed", err);
    return null;
  }
}

export async function agentExtendSoft(limitId: string): Promise<NudgeRuntime | null> {
  try {
    return await invoke<NudgeRuntime>("nudge_extend_soft", { limitId });
  } catch (err) {
    console.warn("agentExtendSoft failed", err);
    return null;
  }
}

export function onNudgeHit(cb: (payload: NudgeHitPayload) => void): Promise<() => void> {
  return listen<NudgeHitPayload>("nova://nudge-hit", (e) => cb(e.payload));
}

export function onNudgeRuntime(cb: (runtime: NudgeRuntime) => void): Promise<() => void> {
  return listen<NudgeRuntime>("nova://nudge-runtime", (e) => cb(e.payload));
}
