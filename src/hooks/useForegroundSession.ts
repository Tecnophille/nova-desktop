import { useEffect, useRef, useState } from "react";

/** Track continuous foreground stretch for session limits. */
export function useForegroundSession(currentApp: string | null) {
  const [sessionMins, setSessionMins] = useState(0);
  const [app, setApp] = useState<string | null>(currentApp);
  const started = useRef<number>(Date.now());
  const appRef = useRef(currentApp);

  useEffect(() => {
    if (currentApp !== appRef.current) {
      appRef.current = currentApp;
      started.current = Date.now();
      setApp(currentApp);
      setSessionMins(0);
    }
  }, [currentApp]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!appRef.current) {
        setSessionMins(0);
        return;
      }
      setSessionMins(Math.floor((Date.now() - started.current) / 60_000));
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return { sessionApp: app, sessionMins };
}
