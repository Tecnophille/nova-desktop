export function PaywallView({
  isPro,
  onBack,
}: {
  isPro: boolean;
  onBack: () => void;
}) {
  return (
    <div className="content paywall-layout">
      <header className="mode-head">
        <div>
          <p className="mode-kicker">Nova Pro</p>
          <h1>{isPro ? "You’re on Pro" : "Hard boundaries + full coach"}</h1>
          <p className="mode-sub">
            Free: tracking + one soft limit. Pro: hard mode, unlimited limits, richer weekly report,
            focus gates.
          </p>
        </div>
      </header>

      <ul className="paywall-list">
        <li>
          <strong>Hard boundaries</strong>
          <span>High-friction unlock when you opt in — soft never auto-promotes.</span>
        </li>
        <li>
          <strong>Unlimited limits</strong>
          <span>Per app and category, with schedules and session stretches.</span>
        </li>
        <li>
          <strong>Coach + weekly report</strong>
          <span>Same Supabase account as mobile — entitlement syncs via RevenueCat webhook.</span>
        </li>
      </ul>

      {isPro ? (
        <p className="muted">Entitlement is active on this account. Manage billing in the mobile app or App Store / Play.</p>
      ) : (
        <div className="desk-panel">
          <p>
            Desktop reads Pro from your Nova subscription. Purchase or restore on the mobile app,
            then reopen desktop — entitlement syncs automatically.
          </p>
          <a
            className="btn btn-primary"
            href="https://nova-ai.app"
            target="_blank"
            rel="noreferrer"
          >
            Open Nova mobile
          </a>
        </div>
      )}

      <button type="button" className="btn btn-quiet" onClick={onBack}>
        Back
      </button>
    </div>
  );
}
