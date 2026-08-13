export function PaywallView({
  isPro,
  onBack,
}: {
  isPro: boolean;
  onBack: () => void;
}) {
  return (
    <div className="paywall-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Plan</p>
          <h1>{isPro ? "You’re on Pro" : "Free vs Pro"}</h1>
          <p className="mode-sub">
            Free is enough to start. Pro adds hard boundaries and a fuller weekly story — billed on
            mobile, same account.
          </p>
        </div>
      </header>

      <div className="plan-compare">
        <article className={`plan-card ${isPro ? "" : "on"}`}>
          <p className="rail-label">Free</p>
          <h2>Start here</h2>
          <ul>
            <li>Live capture on this PC</li>
            <li>One soft reminder</li>
            <li>Focus, desk, and coach</li>
          </ul>
        </article>
        <article className={`plan-card ${isPro ? "on" : ""}`}>
          <p className="rail-label">Pro</p>
          <h2>More friction when you ask</h2>
          <ul>
            <li>Hard boundaries (reason to continue)</li>
            <li>Unlimited limits + schedules</li>
            <li>Richer weekly report</li>
          </ul>
        </article>
      </div>

      {isPro ? (
        <p className="muted">Manage billing in the Nova mobile app or App Store / Play.</p>
      ) : (
        <div className="desk-panel">
          <p>Buy or restore Pro on mobile. Reopen desktop — entitlement syncs automatically.</p>
          <a className="btn btn-primary" href="https://nova-ai.app" target="_blank" rel="noreferrer">
            Open Nova mobile
          </a>
        </div>
      )}

      <button type="button" className="btn btn-quiet" onClick={onBack}>
        Back to account
      </button>
    </div>
  );
}
