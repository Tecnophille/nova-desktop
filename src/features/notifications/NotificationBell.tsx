import { useEffect, useRef, useState } from "react";
import type { AppNotification } from "../../lib/notifications";

export function NotificationBell({
  items,
  unread,
  onMarkRead,
  onMarkAll,
}: {
  items: AppNotification[];
  unread: number;
  onMarkRead: (id: string) => void;
  onMarkAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div className="notif" ref={ref}>
      <button
        type="button"
        className="notif-bell"
        aria-label={unread ? `${unread} unread notifications` : "Notifications"}
        onClick={() => {
          setOpen((v) => !v);
          if (!open && unread) onMarkAll();
        }}
      >
        <span aria-hidden>◉</span>
        {unread > 0 ? <i className="notif-dot" /> : null}
      </button>

      {open ? (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <header>
            <strong>Notifications</strong>
            <button type="button" onClick={onMarkAll}>
              Mark all read
            </button>
          </header>
          {items.length === 0 ? (
            <p className="notif-empty">You’re caught up.</p>
          ) : (
            <ul>
              {items.slice(0, 20).map((n) => (
                <li
                  key={n.id}
                  className={n.read ? "" : "unread"}
                  onClick={() => onMarkRead(n.id)}
                >
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                  <em>
                    {new Date(n.createdAt).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </em>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
