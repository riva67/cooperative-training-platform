import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, dateTime } from './api';

// Bell in the header: unread count, and a list of the latest notifications.
// Refreshes every minute. `tabFor(message)` picks the tab a notification opens (or null).
export default function NotificationBell({ onNavigate, tabFor }) {
  const [data, setData] = useState({ items: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setData(await api.notifications());
    } catch {
      /* keep the last list; the page shows its own errors */
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  // close when clicking outside
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const toggle = () => {
    if (!open) load();
    setOpen(!open);
  };

  const readAll = async () => {
    try {
      await api.markAllRead();
      await load();
    } catch {
      /* ignore */
    }
  };

  const openOne = async (n) => {
    try {
      if (!n.isRead) await api.markRead(n.id);
    } catch {
      /* ignore */
    }
    const tab = tabFor?.(n.message);
    if (tab) onNavigate(tab);
    setOpen(false);
    load();
  };

  return (
    <div className="notif" ref={boxRef}>
      <button className="menu-btn notif-btn" onClick={toggle} aria-label="الإشعارات">
        🔔
        {data.unreadCount > 0 && <span className="notif-count">{data.unreadCount > 99 ? '99+' : data.unreadCount}</span>}
      </button>
      {open && (
        <div className="notif-panel">
          <div className="notif-head">
            <strong>الإشعارات</strong>
            {data.unreadCount > 0 && <button className="notif-link" onClick={readAll}>تعليم الكل كمقروء</button>}
          </div>
          {data.items.length === 0 ? (
            <p className="muted" style={{ padding: '14px 16px', margin: 0 }}>لا توجد إشعارات.</p>
          ) : (
            <ul className="notif-list">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button className={n.isRead ? 'notif-item' : 'notif-item unread'} onClick={() => openOne(n)}>
                    <span>{n.message}</span>
                    <small className="muted">{dateTime(n.createdAt)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
