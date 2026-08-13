import { useEffect, useMemo, useRef, useState } from "react";

export type PaletteAction = {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
};

/** Granola-style command palette — Ctrl+K. */
export function CommandPalette({
  open,
  onClose,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  actions: PaletteAction[];
}) {
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) {
      setQ("");
      setActive(0);
      return;
    }
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(s) ||
        a.hint?.toLowerCase().includes(s) ||
        a.group.toLowerCase().includes(s),
    );
  }, [actions, q]);

  const groups = useMemo(() => {
    const map = new Map<string, PaletteAction[]>();
    for (const a of filtered) {
      const list = map.get(a.group) ?? [];
      list.push(a);
      map.set(a.group, list);
    }
    return [...map.entries()];
  }, [filtered]);

  useEffect(() => {
    setActive(0);
  }, [q]);

  if (!open) return null;

  function run(i: number) {
    const a = filtered[i];
    if (!a) return;
    onClose();
    a.run();
  }

  let flatIndex = -1;

  return (
    <div className="palette-layer" role="dialog" aria-modal="true" aria-label="Command palette">
      <button type="button" className="palette-scrim" aria-label="Close" onClick={onClose} />
      <div className="palette-card">
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Jump, start focus, capture…"
          aria-label="Command search"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            }
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(filtered.length - 1, i + 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            }
            if (e.key === "Enter") {
              e.preventDefault();
              run(active);
            }
          }}
        />
        <div className="palette-list">
          {filtered.length === 0 ? (
            <p className="muted palette-empty">No matches</p>
          ) : (
            groups.map(([group, items]) => (
              <div key={group} className="palette-group">
                <p className="palette-group-label">{group}</p>
                <ul>
                  {items.map((a) => {
                    flatIndex += 1;
                    const i = flatIndex;
                    return (
                      <li key={a.id}>
                        <button
                          type="button"
                          className={i === active ? "on" : ""}
                          onMouseEnter={() => setActive(i)}
                          onClick={() => run(i)}
                        >
                          <span>{a.label}</span>
                          <em>{a.hint ?? ""}</em>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
        <p className="palette-foot">↑↓ enter · esc close · Ctrl+K anytime</p>
      </div>
    </div>
  );
}
