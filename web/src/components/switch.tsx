/** An on/off switch; its visible text goes beside it. */
export function Switch({ label, on, toggle }: { label: string; on: boolean; toggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={toggle}
      class="relative h-5 w-9 shrink-0 rounded-full border border-border"
    >
      <span
        aria-hidden="true"
        class={`absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full bg-text transition-transform ${on ? 'translate-x-4' : ''}`}
      />
    </button>
  );
}
