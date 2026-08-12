import { useCallback, useEffect, useState } from "react";
import {
  allQuestsDone,
  emptyTodayState,
  loadTodayPath,
  localDateKey,
  saveTodayPath,
  type DayArcStep,
  type TodayQuestId,
  type TodayQuestState,
} from "../lib/path";

export function useTodayPath() {
  const [state, setState] = useState<TodayQuestState>(() => loadTodayPath());

  useEffect(() => {
    const today = localDateKey();
    if (state.dateKey !== today) {
      const next = emptyTodayState(today);
      setState(next);
      saveTodayPath(next);
    }
  }, [state.dateKey]);

  const persist = useCallback((next: TodayQuestState) => {
    const celebrated =
      allQuestsDone(next) && !next.celebrated ? true : next.celebrated;
    const final = { ...next, celebrated };
    setState(final);
    saveTodayPath(final);
    return final;
  }, []);

  const completeQuest = useCallback(
    (id: TodayQuestId) => {
      const patch =
        id === "brief"
          ? { briefDone: true }
          : id === "boundary"
            ? { boundaryDone: true }
            : { focusDone: true };
      return persist({ ...state, ...patch });
    },
    [persist, state],
  );

  const completeArc = useCallback(
    (step: DayArcStep) => {
      if (step === "evening") return persist({ ...state, eveningDone: true });
      if (step === "sleep") return persist({ ...state, sleepDone: true });
      return completeQuest(step);
    },
    [completeQuest, persist, state],
  );

  return { state, completeQuest, completeArc, persist };
}
