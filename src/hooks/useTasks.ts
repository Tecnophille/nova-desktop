import { useCallback, useState } from "react";
import { loadTasks, saveTasks, uid, type Task, type TaskStatus } from "../lib/storage";

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>(() => loadTasks());

  const persist = useCallback((next: Task[]) => {
    setTasks(next);
    saveTasks(next);
  }, []);

  const add = useCallback(
    (title: string) => {
      const t = title.trim();
      if (!t) return;
      const task: Task = {
        id: uid("task"),
        title: t,
        status: "review",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      persist([task, ...tasks]);
    },
    [persist, tasks],
  );

  const setStatus = useCallback(
    (id: string, status: TaskStatus) => {
      persist(
        tasks.map((t) =>
          t.id === id ? { ...t, status, updatedAt: new Date().toISOString() } : t,
        ),
      );
    },
    [persist, tasks],
  );

  const remove = useCallback(
    (id: string) => {
      persist(tasks.filter((t) => t.id !== id));
    },
    [persist, tasks],
  );

  return { tasks, add, setStatus, remove };
}
