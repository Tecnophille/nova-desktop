import { useEffect, useState } from "react";
import {
  emitHardOverlayAction,
  emitHardOverlayReady,
  getHardNudge,
  hideHardOverlay,
  onHardNudgePayload,
} from "../../lib/hardOverlay";
import { agentUnlockHard } from "../../lib/nudgeAgent";
import type { ActiveNudge } from "../../lib/storage";
import { HardNudgeOverlay } from "./NudgeOverlays";

/** Dedicated always-on-top window — hard limits stay above other apps. */
export function HardOverlayApp() {
  const [nudge, setNudge] = useState<ActiveNudge | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void getHardNudge().then((next) => {
      if (next) setNudge(next);
    });
    void onHardNudgePayload((next) => setNudge(next)).then((fn) => {
      unlisten = fn;
    });
    void emitHardOverlayReady();
    return () => unlisten?.();
  }, []);

  if (!nudge) {
    return (
      <div className="nudge-layer hard os-overlay" role="status">
        <div className="nudge-card hard">
          <p className="nudge-kicker">Hard limit</p>
          <h2>Staying on top</h2>
          <p>We don’t close the app. This window stays above it until you choose.</p>
        </div>
      </div>
    );
  }

  return (
    <HardNudgeOverlay
      os
      nudge={nudge}
      onStayAway={() => {
        void hideHardOverlay();
        void emitHardOverlayAction({ action: "stay" });
      }}
      onUnlock={(reason) => {
        if (reason.trim().length < 3) return false;
        void agentUnlockHard(nudge.limitId);
        void emitHardOverlayAction({ action: "unlock", reason });
        return true;
      }}
      onFocus={() => {
        void hideHardOverlay();
        void emitHardOverlayAction({ action: "focus" });
      }}
    />
  );
}
