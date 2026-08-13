import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import App from "./App";
import { HardOverlayApp } from "./features/nudges/HardOverlayApp";
import "./styles.css";

function isHardOverlayWindow(): boolean {
  try {
    if (getCurrentWebviewWindow().label === "hard-overlay") return true;
  } catch {
    /* browser preview */
  }
  return new URLSearchParams(window.location.search).get("overlay") === "hard";
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isHardOverlayWindow() ? <HardOverlayApp /> : <App />}
  </StrictMode>,
);
