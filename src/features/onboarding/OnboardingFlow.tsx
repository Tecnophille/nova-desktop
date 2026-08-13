import { useMemo, useState } from "react";
import { sendOnboardingCompleteEmail } from "../../lib/email";
import { APP_PRESETS, CATEGORY_PRESETS } from "../../lib/limits";
import { pushNotification } from "../../lib/notifications";
import { completeDesktopOnboarding } from "../../lib/onboarding";
import { saveSchedulePrefs } from "../../lib/storage";

const TIME_OPTIONS = [
  "06:00",
  "06:30",
  "07:00",
  "07:30",
  "08:00",
  "08:30",
  "09:00",
  "09:30",
  "10:00",
  "11:00",
  "12:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
  "17:30",
  "18:00",
  "18:30",
  "19:00",
  "20:00",
  "21:00",
  "21:30",
  "22:00",
  "22:30",
  "23:00",
];

type OnboardingLimit = {
  kind: "app" | "category";
  target: string;
  label: string;
  softDailyMins: number;
};

const LIMIT_CHIPS: OnboardingLimit[] = [
  ...CATEGORY_PRESETS.map((p) => ({
    kind: "category" as const,
    target: p.target,
    label: p.label,
    softDailyMins: p.softDailyMins,
  })),
  ...APP_PRESETS.filter((p) => ["chrome", "discord", "spotify", "slack"].includes(p.target)).map(
    (p) => ({
      kind: "app" as const,
      target: p.target,
      label: p.label,
      softDailyMins: p.softDailyMins,
    }),
  ),
];

type Step = "name" | "work" | "sleep" | "protect" | "limit" | "start";

export type { OnboardingLimit };

export type OnboardingResult = {
  intention: string;
  limit?: OnboardingLimit;
  startFocus: boolean;
};

export function OnboardingFlow({
  userId,
  initialName,
  onDone,
}: {
  userId: string;
  initialName?: string | null;
  onDone: (result: OnboardingResult) => Promise<void> | void;
}) {
  const startSteps = useMemo<Step[]>(() => {
    const head: Step[] =
      initialName && initialName.trim().length >= 2 ? ["work", "sleep"] : ["name", "work", "sleep"];
    return [...head, "protect", "limit", "start"];
  }, [initialName]);
  const [stepIndex, setStepIndex] = useState(0);
  const [fullName, setFullName] = useState(initialName?.trim() ?? "");
  const [occupation, setOccupation] = useState("");
  const [workStart, setWorkStart] = useState("09:00");
  const [workEnd, setWorkEnd] = useState("18:00");
  const [sleepStart, setSleepStart] = useState("23:00");
  const [sleepEnd, setSleepEnd] = useState("07:00");
  const [intention, setIntention] = useState("");
  const [pickedLimit, setPickedLimit] = useState<OnboardingLimit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const step = startSteps[stepIndex] ?? "start";
  const progress = (stepIndex + 1) / startSteps.length;
  const showOccupation = step === "name" || (step === "work" && !startSteps.includes("name"));

  async function finish(startFocus: boolean) {
    setBusy(true);
    setError(null);
    try {
      await completeDesktopOnboarding(userId, {
        fullName: fullName.trim(),
        occupation,
        workStartTime: workStart,
        workEndTime: workEnd,
        sleepStartTime: sleepStart,
        sleepEndTime: sleepEnd,
      });
      saveSchedulePrefs({
        workStartTime: workStart,
        workEndTime: workEnd,
        sleepStartTime: sleepStart,
        sleepEndTime: sleepEnd,
      });
      const mail = await sendOnboardingCompleteEmail(userId, fullName.trim());
      pushNotification({
        title: "You're set up",
        body: "Work and sleep hours saved. Nova will stay quiet overnight.",
        kind: "system",
      });
      if (mail.ok && !mail.skipped) {
        pushNotification({
          title: "Onboarding email sent",
          body: "A short note is on its way to your inbox.",
          kind: "email",
        });
      } else if (!mail.ok) {
        pushNotification({
          title: "Onboarding email didn’t send",
          body: mail.message ?? "Your profile is saved — email can retry later.",
          kind: "email",
        });
      }
      await onDone({
        intention: intention.trim(),
        limit: pickedLimit ?? undefined,
        startFocus,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish onboarding");
    } finally {
      setBusy(false);
    }
  }

  async function continueNext() {
    setError(null);
    if (step === "name" && fullName.trim().length < 2) {
      setError("What should Nova call you?");
      return;
    }
    if (step === "work" && workStart === workEnd) {
      setError("Work start and end need to differ.");
      return;
    }
    if (step === "sleep" && sleepStart === sleepEnd) {
      setError("Sleep start and end need to differ.");
      return;
    }
    if (step === "protect" && intention.trim().length < 2) {
      setError("Name one thing you’re protecting today.");
      return;
    }

    if (step === "start") {
      await finish(false);
      return;
    }

    if (stepIndex < startSteps.length - 1) {
      setStepIndex((i) => i + 1);
    }
  }

  return (
    <div className="onboard-shell">
      <div className="onboard-progress" aria-hidden>
        <i style={{ width: `${progress * 100}%` }} />
      </div>

      <div className="onboard-card">
        {step === "name" ? (
          <>
            <p className="eyebrow">You</p>
            <h1>What should Nova call you?</h1>
            <p className="lede">One name — then we protect your work hours.</p>
            <div className="field">
              <label htmlFor="on-name">Name</label>
              <input
                id="on-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="field">
              <label htmlFor="on-job">What kind of work? (optional)</label>
              <input
                id="on-job"
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                placeholder="Designer, engineer, founder…"
              />
            </div>
          </>
        ) : null}

        {step === "work" ? (
          <>
            <p className="eyebrow">Work</p>
            <h1>When do you work?</h1>
            <p className="lede">
              Focus stays protected inside this window. Outside it, Nova treats time as evening.
            </p>
            {showOccupation ? (
              <div className="field">
                <label htmlFor="on-job-work">What kind of work? (optional)</label>
                <input
                  id="on-job-work"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  placeholder="Designer, engineer, founder…"
                />
              </div>
            ) : null}
            <div className="time-row">
              <div className="field">
                <label htmlFor="ws">Starts</label>
                <select id="ws" value={workStart} onChange={(e) => setWorkStart(e.target.value)}>
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="we">Ends</label>
                <select id="we" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)}>
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        ) : null}

        {step === "sleep" ? (
          <>
            <p className="eyebrow">Sleep</p>
            <h1>When should Nova stay quiet?</h1>
            <p className="lede">No coaching nudges while you’re meant to be resting.</p>
            <div className="time-row">
              <div className="field">
                <label htmlFor="ss">Sleep</label>
                <select id="ss" value={sleepStart} onChange={(e) => setSleepStart(e.target.value)}>
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="se">Wake</label>
                <select id="se" value={sleepEnd} onChange={(e) => setSleepEnd(e.target.value)}>
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        ) : null}

        {step === "protect" ? (
          <>
            <p className="eyebrow">Protect</p>
            <h1>What matters today?</h1>
            <p className="lede">One thing. Focus will use this as the block title.</p>
            <div className="field">
              <label htmlFor="on-intent">Protect today</label>
              <input
                id="on-intent"
                value={intention}
                onChange={(e) => setIntention(e.target.value)}
                placeholder="Ship the recap, write the brief…"
                autoFocus
              />
            </div>
          </>
        ) : null}

        {step === "limit" ? (
          <>
            <p className="eyebrow">Limit</p>
            <h1>Anything that steals time?</h1>
            <p className="lede">Optional. Soft toast in the Windows tray — even if Nova isn’t open.</p>
            <div className="desk-chips big">
              {LIMIT_CHIPS.map((p) => (
                <button
                  key={`${p.kind}-${p.target}`}
                  type="button"
                  className={`chip pressable ${pickedLimit?.target === p.target ? "on" : ""}`}
                  onClick={() =>
                    setPickedLimit((cur) =>
                      cur?.target === p.target
                        ? null
                        : {
                            kind: p.kind,
                            target: p.target,
                            label: p.label,
                            softDailyMins: p.softDailyMins,
                          },
                    )
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>
            {pickedLimit ? (
              <p className="muted">Soft limit on {pickedLimit.label} · {pickedLimit.softDailyMins}m / day</p>
            ) : (
              <p className="muted">Skip if you’re not sure. You can set one on Watch.</p>
            )}
          </>
        ) : null}

        {step === "start" ? (
          <>
            <p className="eyebrow">Focus</p>
            <h1>Protect the next 25 minutes?</h1>
            <p className="lede">
              {intention.trim()
                ? `“${intention.trim()}” is on your desk. Start focus, or enter Watch.`
                : "Start focus, or enter Watch and Nova will suggest the next move."}
            </p>
          </>
        ) : null}

        {error ? <p className="status err">{error}</p> : null}

        <div className="onboard-actions">
          {stepIndex > 0 ? (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              disabled={busy}
            >
              Back
            </button>
          ) : (
            <span />
          )}
          {step === "start" ? (
            <div className="onboard-start-actions">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => void finish(false)}
                disabled={busy}
              >
                {busy ? "Saving…" : "Enter Watch"}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void finish(true)}
                disabled={busy}
              >
                {busy ? "Saving…" : "Start 25 minutes"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void continueNext()}
              disabled={busy}
            >
              {step === "limit" && !pickedLimit ? "Skip" : "Continue"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
