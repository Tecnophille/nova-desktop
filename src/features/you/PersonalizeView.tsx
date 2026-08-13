import { useState } from "react";
import { normalizePersonality, VOICES, type VoiceId } from "../../lib/personality";
import { TeachLoop } from "../delight/TeachLoop";

export function PersonalizeView({
  value,
  savedValue,
  name,
  onChange,
  onSave,
  onTryCoach,
}: {
  value: string;
  savedValue?: string | null;
  name?: string | null;
  onChange: (id: VoiceId) => void;
  onSave: () => Promise<void> | void;
  onTryCoach?: () => void;
}) {
  const voice = normalizePersonality(value);
  const saved = normalizePersonality(savedValue);
  const dirty = voice !== saved;
  const meta = VOICES.find((v) => v.id === voice)!;
  const first = (name ?? "").trim().split(/\s+/)[0] || null;
  const [busy, setBusy] = useState(false);

  return (
    <div className="personalize-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Coach voice</p>
          <h1>How should Nova talk to you?</h1>
          <p className="mode-sub">
            Same voices as mobile. Pick one, hear a line, then save. You can change it anytime.
          </p>
        </div>
      </header>

      <div className="voice-hero">
        <TeachLoop scene="coach" size="sm" />
        <div className="voice-preview bubble assistant">
          <p className="rail-label">{meta.label} preview</p>
          <p>
            {first ? `${first}, ` : ""}
            {meta.sample}
          </p>
        </div>
      </div>

      <div className="voice-grid" role="listbox" aria-label="Coach voice">
        {VOICES.map((v) => (
          <button
            key={v.id}
            type="button"
            role="option"
            aria-selected={voice === v.id}
            className={`voice-card pressable ${voice === v.id ? "on" : ""}`}
            onClick={() => onChange(v.id)}
          >
            <strong>{v.label}</strong>
            <span>{v.blurb}</span>
          </button>
        ))}
      </div>

      <div className="account-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!dirty || busy}
          onClick={() => {
            void (async () => {
              setBusy(true);
              try {
                await onSave();
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          {busy ? "Saving…" : dirty ? `Save ${meta.label}` : `${meta.label} is saved`}
        </button>
        {onTryCoach ? (
          <button type="button" className="btn btn-quiet" onClick={onTryCoach}>
            Try in Coach
          </button>
        ) : null}
      </div>
    </div>
  );
}
