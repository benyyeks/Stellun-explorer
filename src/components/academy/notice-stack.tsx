import { useEffect, useState } from "react";
import {
  markAllNoticesRead,
  markNoticeRead,
  NOTICES_EVENT,
  readNotices,
  type AcademyNotice,
} from "@/lib/academy-notify";

/** Unread Academy notifications, shown at the top of the Academy. */
export function NoticeStack() {
  const [items, setItems] = useState<AcademyNotice[]>([]);

  useEffect(() => {
    const load = () => setItems(readNotices().filter((n) => !n.read));
    load();
    window.addEventListener(NOTICES_EVENT, load);
    return () => window.removeEventListener(NOTICES_EVENT, load);
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="ac-notice-stack" aria-label="Academy notifications" aria-live="polite">
      {items.slice(0, 3).map((n) => (
        <article key={n.id} className="ac-notice">
          <div className="ac-notice-title">{n.title}</div>
          <div className="ac-setting-help">{n.body}</div>
          <div className="ac-notice-actions">
            <button type="button" className="ac-btn ac-btn--ghost ac-btn--sm" onClick={() => markNoticeRead(n.id)}>
              Dismiss
            </button>
          </div>
        </article>
      ))}
      {items.length > 1 ? (
        <button type="button" className="ac-btn ac-btn--ghost ac-btn--sm" onClick={() => markAllNoticesRead()}>
          Mark all as read
        </button>
      ) : null}
    </section>
  );
}
