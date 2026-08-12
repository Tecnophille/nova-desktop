import { useCallback, useEffect, useState } from "react";
import {
  getPrivacySettings,
  getTodaySummary,
  getWeekTrend,
  setPrivacySetting,
  type PrivacySettings,
  type TodaySummary,
  type WeekDay,
} from "../lib/native";
import { maybeAutoSync } from "../lib/sync";

export function useToday(pollMs = 4000) {
  const [summary, setSummary] = useState<TodaySummary | null>(null);
  const [week, setWeek] = useState<WeekDay[]>([]);
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [today, settings, trend] = await Promise.all([
        getTodaySummary(),
        getPrivacySettings(),
        getWeekTrend().catch(() => [] as WeekDay[]),
      ]);
      setSummary(today);
      setPrivacy(settings);
      setWeek(trend);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), pollMs);
    const syncId = window.setInterval(() => void maybeAutoSync(), 5 * 60_000);
    return () => {
      window.clearInterval(id);
      window.clearInterval(syncId);
    };
  }, [pollMs, refresh]);

  const updatePrivacy = useCallback(
    async (key: "capture_titles" | "category_sync" | "start_on_login", value: boolean) => {
      const next = await setPrivacySetting(key, value);
      setPrivacy(next);
      return next;
    },
    [],
  );

  return { summary, week, privacy, error, refresh, updatePrivacy };
}
