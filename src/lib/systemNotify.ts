import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

let permissionReady: Promise<boolean> | null = null;

async function ensurePermission(): Promise<boolean> {
  if (!permissionReady) {
    permissionReady = (async () => {
      try {
        let granted = await isPermissionGranted();
        if (!granted) {
          const permission = await requestPermission();
          granted = permission === "granted";
        }
        return granted;
      } catch (err) {
        console.warn("system notification permission failed", err);
        return false;
      }
    })();
  }
  return permissionReady;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  return ensurePermission();
}

/** Windows / macOS notification-center toast via Tauri. */
export async function systemNotify(title: string, body: string): Promise<void> {
  try {
    const ok = await ensurePermission();
    if (!ok) return;
    sendNotification({ title, body });
  } catch (err) {
    console.warn("systemNotify failed", err);
  }
}
