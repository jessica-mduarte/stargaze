import type { RefObject } from 'preact';
import { useState } from 'preact/hooks';
import { readStored, store } from '../stored';
import { Icon } from '../theme/icons';

/*
 * Resizing the conversation window (add-agent-lanes D10). It is anchored at the bottom right,
 * so its top edge, its left edge and the corner between them move. The width kept is the
 * conversation's: opening the lanes list widens the window. The page may be smaller than the
 * kept size; the window's classes hold it inside the page. On a phone there is nothing to
 * resize.
 */

export const SIZE_KEY = 'stargaze.conversation-size';
export const MIN_WIDTH = 340;
export const MIN_HEIGHT = 320;
const STEP = 16;

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(value, max)));

/** The style that carries the size, and the handles. */
export function useResize(
  frame: RefObject<HTMLElement | null>,
  conversation: RefObject<HTMLElement | null>,
) {
  // Kept as the style itself; empty for the default size.
  const [style, setStyle] = useState(() => readStored(SIZE_KEY) ?? '');
  const resize = (next: string) => {
    setStyle(next);
    store(SIZE_KEY, next);
  };
  const measure = () => ({
    width: conversation.current!.offsetWidth,
    height: frame.current!.offsetHeight,
    lanes: frame.current!.offsetWidth - conversation.current!.offsetWidth,
  });
  /** Resizes by a distance from a measured size, for a drag the one it began with. */
  const grow = (from: ReturnType<typeof measure>, x: number, y: number) => {
    const width = clamp(from.width + x, MIN_WIDTH, innerWidth - 32 - from.lanes);
    const height = clamp(from.height + y, MIN_HEIGHT, innerHeight - 88);
    resize(`--chat-w:${width}px;--chat-h:${height}px`);
  };
  const drag = (x: number, y: number) => ({
    onPointerDown: (event: PointerEvent) => {
      if (event.button !== 0) return;
      const handle = event.currentTarget as HTMLElement;
      const from = measure();
      handle.setPointerCapture?.(event.pointerId);
      handle.onpointermove = (move) =>
        grow(from, x * (event.clientX - move.clientX), y * (event.clientY - move.clientY));
      handle.onpointerup = handle.onpointercancel = () => (handle.onpointermove = null);
    },
    onDblClick: () => resize(''),
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const x = { ArrowLeft: STEP, ArrowRight: -STEP }[event.key] ?? 0;
    const y = { ArrowUp: STEP, ArrowDown: -STEP }[event.key] ?? 0;
    if (!x && !y) return;
    event.preventDefault();
    grow(measure(), x, y);
  };
  const edge = 'absolute z-20 touch-none hover:bg-accent max-md:hidden';
  return {
    style,
    handles: (
      <>
        <div class={`${edge} inset-x-0 top-0 h-1.5 cursor-ns-resize`} {...drag(0, 1)} />
        <div class={`${edge} inset-y-0 left-0 w-1.5 cursor-ew-resize`} {...drag(1, 0)} />
        <button
          type="button"
          aria-label="Resize the conversation with the arrow keys"
          title="Drag to resize, double-click to reset"
          class="absolute top-0 left-0 z-20 h-4 w-4 cursor-nwse-resize touch-none text-text-muted hover:text-accent max-md:hidden"
          onKeyDown={onKeyDown}
          {...drag(1, 1)}
        >
          <Icon name="resize-corner" />
        </button>
      </>
    ),
  };
}
