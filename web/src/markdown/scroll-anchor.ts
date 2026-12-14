import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

/*
 * Keeps the reader's place when a document's content is replaced: the heading at the top
 * of the viewport stays at the same height on screen. When that heading is gone from the
 * new content, the page scroll is left as it is.
 */

interface Anchor {
  id: string;
  top: number;
}

/** Headings rendered by <Markdown> carry ids starting with `h-`. */
const HEADINGS =
  'h1[id^="h-"], h2[id^="h-"], h3[id^="h-"], h4[id^="h-"], h5[id^="h-"], h6[id^="h-"]';

/** The last heading at or above the top of the viewport, or null at the top of the page. */
function findAnchor(container: HTMLElement): Anchor | null {
  let anchor: Anchor | null = null;
  for (const heading of container.querySelectorAll<HTMLElement>(HEADINGS)) {
    const top = heading.getBoundingClientRect().top;
    if (top > 1) break;
    anchor = { id: heading.id, top };
  }
  return anchor;
}

/**
 * Call during render with the file and the content being shown. When the same file gets
 * new content, the anchor is measured while the old content is still on screen (render
 * runs before the DOM is updated) and restored once the new content is laid out. Opening
 * another file does not carry the position over.
 */
export function useScrollAnchor(
  path: string,
  content: string | undefined,
  container: RefObject<HTMLElement | null>,
): void {
  const shown = useRef({ path, content });
  const pending = useRef<Anchor | null>(null);
  if (path !== shown.current.path || content !== shown.current.content) {
    const refreshed = path === shown.current.path && shown.current.content !== undefined;
    pending.current = refreshed && container.current ? findAnchor(container.current) : null;
    shown.current = { path, content };
  }
  useLayoutEffect(() => {
    const anchor = pending.current;
    pending.current = null;
    if (!anchor || !container.current) return;
    const heading = [...container.current.querySelectorAll<HTMLElement>(HEADINGS)].find(
      (element) => element.id === anchor.id,
    );
    if (!heading) return;
    const moved = heading.getBoundingClientRect().top - anchor.top;
    if (moved !== 0) window.scrollBy(0, moved);
  }, [content, container]);
}
