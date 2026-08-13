import { useEffect, useRef, useState } from "react";
import {
  clearPendingCheckout,
  loadPendingCheckout,
  openDesktopPortal,
  startDesktopCheckout,
  syncPendingCheckout,
} from "../../lib/billing";
import { fetchSubscription, type SubscriptionInfo } from "../../lib/subscription";

const PRICE_LABEL = import.meta.env.VITE_PRO_PRICE_LABEL || "Billed monthly · cancel anytime";

export function PaywallView({
  isPro,
  userId,
  onBack,
  onRefreshPro,
  onUnlocked,
}: {
  isPro: boolean;
  userId?: string | null;
  onBack: () => void;
  onRefreshPro?: () => Promise<void> | void;
  onUnlocked?: () => void;
}) {
  const [busy, setBusy] = useState<"checkout" | "portal" | "restore" | null>(null);
  const [waiting, setWaiting] = useState(() => Boolean(loadPendingCheckout()));
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<SubscriptionInfo | null>(null);
  const celebrated = useRef(false);
  const wasPro = useRef(isPro);

  useEffect(() => {
    if (!userId) return;
    void fetchSubscription(userId).then(setInfo);
  }, [userId, isPro]);

  useEffect(() => {
    if (isPro && !wasPro.current && !celebrated.current) {
      celebrated.current = true;
      setWaiting(false);
      clearPendingCheckout();
      onUnlocked?.();
    }
    wasPro.current = isPro;
  }, [isPro, onUnlocked]);

  useEffect(() => {
    if (!waiting || isPro) return;

    let stop = false;
    async function tick() {
      if (stop) return;
      try {
        const paid = await syncPendingCheckout();
        await onRefreshPro?.();
        if (paid) return;
      } catch {
        /* webhook may still land */
      }
    }

    void tick();
    const id = window.setInterval(() => void tick(), 3000);
    const onFocus = () => void tick();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stop = true;
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [waiting, isPro, onRefreshPro]);

  async function buy() {
    setError(null);
    setBusy("checkout");
    try {
      await startDesktopCheckout();
      setWaiting(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t open checkout");
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    setError(null);
    setBusy("restore");
    try {
      await syncPendingCheckout().catch(() => false);
      await onRefreshPro?.();
      if (userId) setInfo(await fetchSubscription(userId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t restore entitlement");
    } finally {
      setBusy(null);
    }
  }

  async function portal() {
    setError(null);
    setBusy("portal");
    try {
      await openDesktopPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t open billing portal");
    } finally {
      setBusy(null);
    }
  }

  const renewLabel =
    info?.renewsAt && isPro
      ? `Renews ${new Date(info.renewsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
      : null;

  return (
    <div className="paywall-layout page-enter">
      <header className="mode-head compact">
        <div>
          <p className="mode-kicker">Plan</p>
          <h1>{isPro ? "You’re on Pro" : "Free vs Pro"}</h1>
          <p className="mode-sub">
            Free is this PC only. Pro adds hard limits, extra reminders, and linking phone + other desks.
          </p>
        </div>
      </header>

      <div className="plan-compare">
        <article className={`plan-card ${isPro ? "" : "on"}`}>
          <p className="rail-label">Free</p>
          <h2>Start here</h2>
          <ul>
            <li>This PC only — timelines stay here</li>
            <li>One soft limit</li>
            <li>Focus, desk, and coach</li>
          </ul>
        </article>
        <article className={`plan-card ${isPro ? "on" : ""}`}>
          <p className="rail-label">Pro</p>
          <h2>More friction when you ask</h2>
          <ul>
            <li>Hard limits (stays on top + reason to continue)</li>
            <li>Link phone + other desks — open each device here</li>
            <li>Unlimited limits + richer weekly report</li>
          </ul>
          <p className="plan-price">{PRICE_LABEL}</p>
        </article>
      </div>

      {isPro ? (
        <div className="desk-panel">
          <p>
            {renewLabel ? `${renewLabel}. ` : ""}
            Manage billing here, or on the phone if you bought there.
          </p>
          <div className="now-cta">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => void portal()}
            >
              {busy === "portal" ? "Opening…" : "Manage billing"}
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={() => void restore()}>
              {busy === "restore" ? "Checking…" : "Refresh entitlement"}
            </button>
          </div>
        </div>
      ) : waiting ? (
        <div className="desk-panel warn-panel">
          <strong>Finish checkout in your browser</strong>
          <p className="muted">
            Come back here when you’re done. Pro unlocks on this PC as soon as Stripe confirms — no
            mobile hop.
          </p>
          <div className="now-cta">
            <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void restore()}>
              {busy === "restore" ? "Checking…" : "I’ve paid — unlock now"}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                clearPendingCheckout();
                setWaiting(false);
              }}
            >
              Cancel wait
            </button>
          </div>
        </div>
      ) : (
        <div className="desk-panel">
          <p>Unlock Pro on this desk. Entitlement syncs to the same Nova account.</p>
          <div className="now-cta">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => void buy()}
            >
              {busy === "checkout" ? "Opening Stripe…" : "Unlock Pro on this PC"}
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={() => void restore()}>
              {busy === "restore" ? "Checking…" : "Already Pro? Restore"}
            </button>
          </div>
        </div>
      )}

      {error ? <p className="status billing-error">{error}</p> : null}

      <button type="button" className="btn btn-quiet" onClick={onBack}>
        Back to account
      </button>
    </div>
  );
}
