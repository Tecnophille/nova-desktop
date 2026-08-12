import { useCallback, useEffect, useState } from "react";
import {
  clearNotifications,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  pushNotification,
  subscribeNotifications,
  unreadCount,
  type AppNotification,
} from "../lib/notifications";

export function useNotifications() {
  const [items, setItems] = useState<AppNotification[]>(() => getNotifications());
  const [unread, setUnread] = useState(() => unreadCount());

  useEffect(() => {
    return subscribeNotifications(() => {
      setItems(getNotifications());
      setUnread(unreadCount());
    });
  }, []);

  const notify = useCallback(
    (title: string, body: string, kind?: AppNotification["kind"]) => {
      return pushNotification({ title, body, kind });
    },
    [],
  );

  return {
    items,
    unread,
    notify,
    markRead: markNotificationRead,
    markAllRead: markAllNotificationsRead,
    clear: clearNotifications,
  };
}
