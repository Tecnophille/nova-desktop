import { useCallback, useEffect, useRef, useState } from "react";
import { ensureWelcomeEmail, isBrandNewAuthUser } from "../lib/email";
import { pushNotification } from "../lib/notifications";
import {
  fetchProfile,
  isSupabaseConfigured,
  supabase,
  type Profile,
  type Session,
} from "../lib/supabase";
import { fetchIsPro } from "../lib/subscription";
import { registerDesktopDevice } from "../lib/sync";

export type AuthState = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  isPro: boolean;
  configured: boolean;
};

export function useAuth(): AuthState & {
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
} {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isPro, setIsPro] = useState(false);
  const welcomeFor = useRef<string | null>(null);

  const hydrateUser = useCallback(async (next: Session | null) => {
    setSession(next);
    if (!next?.user) {
      setProfile(null);
      setIsPro(false);
      return;
    }

    void registerDesktopDevice();

    const [p, pro] = await Promise.all([
      fetchProfile(next.user.id),
      fetchIsPro(next.user.id),
    ]);
    setProfile(p);
    setIsPro(pro);

    // Welcome email: once per user after session exists (covers signup + confirm-later).
    const uid = next.user.id;
    if (welcomeFor.current !== uid && isBrandNewAuthUser(next.user.created_at)) {
      welcomeFor.current = uid;
      const name =
        p?.full_name ??
        (next.user.user_metadata?.full_name as string | undefined) ??
        null;
      void ensureWelcomeEmail(uid, name).then((result) => {
        if (!result) return;
        if (result.ok && !result.skipped) {
          pushNotification({
            title: "Welcome email sent",
            body: "Check your inbox for a note from Nova.",
            kind: "email",
          });
        } else if (result.ok && result.skipped) {
          if (result.reason === "resend_not_configured") {
            pushNotification({
              title: "Email not configured",
              body: "Set RESEND_API_KEY on Supabase Edge (send-email) to deliver welcome mail.",
              kind: "email",
            });
          }
        } else if (!result.ok) {
          pushNotification({
            title: "Welcome email didn’t send",
            body: result.message ?? "We’ll retry on next launch.",
            kind: "email",
          });
        }
      });
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setReady(true);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => {
      void hydrateUser(data.session).finally(() => setReady(true));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => {
      void hydrateUser(next);
    });
    return () => sub.subscription.unsubscribe();
  }, [hydrateUser]);

  return {
    ready,
    session,
    profile,
    isPro,
    configured: isSupabaseConfigured,
    refreshProfile: async () => {
      if (session) await hydrateUser(session);
    },
    signOut: async () => {
      if (supabase) await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      setIsPro(false);
    },
  };
}
