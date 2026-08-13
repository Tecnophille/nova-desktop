const SOUND_KEY = "nova.desktop.sound.v1";
const TIP_KEY = "nova.desktop.daily_tip.v1";

export function soundEnabled(): boolean {
  return localStorage.getItem(SOUND_KEY) !== "0";
}

export function setSoundEnabled(on: boolean): void {
  localStorage.setItem(SOUND_KEY, on ? "1" : "0");
}

const BREATH_KEY = "nova.desktop.breath.v1";

export function breathEnabled(): boolean {
  return localStorage.getItem(BREATH_KEY) !== "0";
}

export function setBreathEnabled(on: boolean): void {
  localStorage.setItem(BREATH_KEY, on ? "1" : "0");
}

export function shouldShowDailyTip(): boolean {
  const d = new Date();
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return localStorage.getItem(TIP_KEY) !== key;
}

export function markDailyTipShown(): void {
  const d = new Date();
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  localStorage.setItem(TIP_KEY, key);
}

const HOW_KEY = "nova.desktop.how_it_works.v1";

export function howItWorksDismissed(): boolean {
  return localStorage.getItem(HOW_KEY) === "1";
}

export function dismissHowItWorks(): void {
  localStorage.setItem(HOW_KEY, "1");
}

export const DAILY_TIPS = [
  "Protect one 25m block before noon — soft limits work better after a win.",
  "Name one intention, then start focus. Nova handles the rest of the noise.",
  "If browsers climb, set a soft limit before hard mode. Soft never auto-promotes.",
  "Evening spill is normal. Mark sleep silence so nudges stay quiet overnight.",
  "Ask Coach what to protect next — it sees live apps on this desk.",
];
