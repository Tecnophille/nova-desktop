import { useCallback, useState } from "react";
import {
  loadSchedulePrefs,
  saveSchedulePrefs,
  type SchedulePrefs,
} from "../lib/storage";

export function useSchedule() {
  const [prefs, setPrefs] = useState<SchedulePrefs>(() => loadSchedulePrefs());

  const save = useCallback((next: SchedulePrefs) => {
    saveSchedulePrefs(next);
    setPrefs(next);
  }, []);

  const hydrate = useCallback((patch: Partial<SchedulePrefs>) => {
    setPrefs((prev) => {
      const next: SchedulePrefs = {
        workStartTime: patch.workStartTime || prev.workStartTime,
        workEndTime: patch.workEndTime || prev.workEndTime,
        sleepStartTime: patch.sleepStartTime || prev.sleepStartTime,
        sleepEndTime: patch.sleepEndTime || prev.sleepEndTime,
      };
      saveSchedulePrefs(next);
      return next;
    });
  }, []);

  return { prefs, save, hydrate };
}
