import { useEffect, useRef, useState } from 'preact/hooks';
import type { ActiveChangeListItem } from '../api/types';
import { reviewHref } from './review';

/*
 * Browser notifications for new review requests from agents. Permission is asked only
 * when the user clicks "Enable notifications", and nothing is shown without it. Requests
 * already open when the page loads are not announced; only ones that appear later are.
 */

/** The browser's Notification API, when it has one. */
function api(): typeof Notification | undefined {
  return typeof Notification === 'undefined' ? undefined : Notification;
}

/** Announces each new agent review request in `changes`; `open` navigates to a route. */
export function useReviewNotifications(
  changes: ActiveChangeListItem[] | undefined,
  open: (href: string) => void,
): void {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!changes) return;
    const requests = changes.filter((change) => change.reviewRequest !== null);
    if (seen.current === null) {
      seen.current = new Set(requests.map((change) => change.reviewRequest!));
      return;
    }
    for (const change of requests) {
      const id = change.reviewRequest!;
      if (seen.current.has(id)) continue;
      seen.current.add(id);
      const Api = api();
      if (Api?.permission !== 'granted') continue;
      // The tag makes several open dashboard tabs show one notification.
      const notification = new Api('Review requested', {
        body: `${change.name} is waiting for your review.`,
        tag: `stargaze-review-${id}`,
      });
      notification.onclick = () => {
        window.focus();
        open(reviewHref(change));
        notification.close();
      };
    }
  }, [changes, open]);
}

/** Asks for notification permission, on click only; hidden once the user has answered. */
export function NotificationToggle() {
  const [permission, setPermission] = useState(() => api()?.permission);
  if (permission !== 'default') return null;
  return (
    <button
      type="button"
      class="rounded-md border border-border px-2 py-0.5 text-sm text-text-muted"
      title="Get a browser notification when an agent asks for a review"
      onClick={() => void api()!.requestPermission().then(setPermission)}
    >
      Enable notifications
    </button>
  );
}
