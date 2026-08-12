import { useCallback, useState } from "react";
import { loadIntentions, saveIntentions, uid, type Intention } from "../lib/storage";

export function useIntentions() {
  const [items, setItems] = useState<Intention[]>(() => loadIntentions());

  const persist = useCallback((next: Intention[]) => {
    setItems(next);
    saveIntentions(next);
  }, []);

  const add = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return;
      persist([
        { id: uid("intent"), text: t, done: false, createdAt: new Date().toISOString() },
        ...items,
      ]);
    },
    [items, persist],
  );

  const toggle = useCallback(
    (id: string) => {
      persist(items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
    },
    [items, persist],
  );

  const remove = useCallback(
    (id: string) => {
      persist(items.filter((i) => i.id !== id));
    },
    [items, persist],
  );

  return {
    items,
    open: items.filter((i) => !i.done),
    add,
    toggle,
    remove,
  };
}
