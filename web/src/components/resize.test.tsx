// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { useRef } from 'preact/hooks';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MIN_HEIGHT, MIN_WIDTH, SIZE_KEY, useResize } from './resize';

/* Resizing the conversation window (add-agent-lanes 4.6), beside a lanes strip of 48 px. */

function Window() {
  const frame = useRef<HTMLElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const { style, handles } = useResize(frame, conversation);
  return (
    <aside ref={frame} style={style}>
      {handles}
      <div ref={conversation} />
    </aside>
  );
}

const frame = () => document.querySelector('aside')!;
/** The size asked for; 340 x 576 is the default the classes give. */
const size = () => {
  const read = (name: string) => parseInt(frame().style.getPropertyValue(name), 10);
  return [read('--chat-w') || 340, read('--chat-h') || 576];
};
const grip = () => screen.getByRole('button', { name: /^Resize the conversation/ });
const edge = (cursor: string) => document.querySelector(`.${cursor}`)!;
const drag = (handle: Element, x: number, y: number) => {
  fireEvent.pointerDown(handle, { button: 0, clientX: 500, clientY: 300 });
  fireEvent.pointerMove(handle, { clientX: 500 + x / 2, clientY: 300 + y / 2 });
  fireEvent.pointerMove(handle, { clientX: 500 + x, clientY: 300 + y });
  fireEvent.pointerUp(handle);
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('innerWidth', 1400);
  vi.stubGlobal('innerHeight', 900);
  // happy-dom has no layout.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return size()[0]! + (this.tagName === 'ASIDE' ? 48 : 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size()[1]!);
  render(<Window />);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('spec scenario: dragging the corner up and left grows both, and stops on release', () => {
  drag(grip(), -100, -50);
  expect(size()).toEqual([440, 626]);
  fireEvent.pointerMove(grip(), { clientX: 0, clientY: 0 });
  expect(size()).toEqual([440, 626]);
});

test('each edge changes its own direction only', () => {
  drag(edge('cursor-ew-resize'), -60, -60);
  expect(size()).toEqual([400, 576]);
  drag(edge('cursor-ns-resize'), -60, -60);
  expect(size()).toEqual([400, 636]);
});

test('spec scenario: the arrow keys on the grip move its corner', () => {
  fireEvent.keyDown(grip(), { key: 'ArrowLeft' });
  fireEvent.keyDown(grip(), { key: 'ArrowUp' });
  expect(size()).toEqual([356, 592]);
  fireEvent.keyDown(grip(), { key: 'ArrowRight' });
  fireEvent.keyDown(grip(), { key: 'ArrowDown' });
  fireEvent.keyDown(grip(), { key: 'a' });
  expect(size()).toEqual([340, 576]);
});

test('the window stays between its smallest size and the page', () => {
  drag(grip(), 900, 900);
  expect(size()).toEqual([MIN_WIDTH, MIN_HEIGHT]);
  drag(grip(), -5000, -5000);
  expect(size()).toEqual([1400 - 32 - 48, 900 - 88]);
});

test('spec scenario: the size is remembered, and a double-click restores the default', () => {
  drag(grip(), -100, -50);
  cleanup();
  render(<Window />);
  expect(size()).toEqual([440, 626]);
  fireEvent.dblClick(grip());
  expect(size()).toEqual([340, 576]);
  cleanup();
  render(<Window />);
  expect(size()).toEqual([340, 576]);
});

test('a stored size that makes no sense is ignored', () => {
  cleanup();
  localStorage.setItem(SIZE_KEY, 'wide');
  render(<Window />);
  expect(size()).toEqual([340, 576]);
});

test('on a phone no handle is shown', () => {
  for (const handle of [grip(), edge('cursor-ew-resize'), edge('cursor-ns-resize')]) {
    expect(handle.classList.contains('max-md:hidden')).toBe(true);
  }
});
