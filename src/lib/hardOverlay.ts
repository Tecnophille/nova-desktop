import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import type { ActiveNudge } from "./storage";

export type HardOverlayAction = {
  action: "stay" | "unlock" | "focus";
  reason?: string;
};

export async function showHardOverlay(nudge: ActiveNudge): Promise<void> {
  await invoke("show_hard_overlay", { nudge });
  await emit("nova://hard-nudge", nudge);
}

export async function hideHardOverlay(): Promise<void> {
  await invoke("hide_hard_overlay");
}

export async function getHardNudge(): Promise<ActiveNudge | null> {
  return invoke("get_hard_nudge");
}

export async function onHardOverlayReady(cb: () => void): Promise<() => void> {
  return listen("nova://hard-nudge-ready", () => cb());
}

export async function onHardOverlayAction(
  cb: (payload: HardOverlayAction) => void,
): Promise<() => void> {
  return listen<HardOverlayAction>("nova://hard-nudge-action", (e) => cb(e.payload));
}

export async function emitHardOverlayAction(payload: HardOverlayAction): Promise<void> {
  await emit("nova://hard-nudge-action", payload);
}

export async function emitHardOverlayReady(): Promise<void> {
  await emit("nova://hard-nudge-ready");
}

export async function onHardNudgePayload(
  cb: (nudge: ActiveNudge) => void,
): Promise<() => void> {
  return listen<ActiveNudge>("nova://hard-nudge", (e) => cb(e.payload));
}

export async function revealMainWindow(): Promise<void> {
  try {
    const { getAllWebviewWindows } = await import("@tauri-apps/api/webviewWindow");
    const main = (await getAllWebviewWindows()).find((w) => w.label === "main");
    await main?.unminimize();
    await main?.show();
    await main?.setFocus();
  } catch {
    /* ignore */
  }
}
