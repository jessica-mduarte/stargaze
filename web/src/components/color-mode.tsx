import { useEffect, useState } from 'preact/hooks';

/*
 * Light and dark mode. `theme-init.js` sets `data-theme` on <html> before the app loads;
 * this toggle flips it and remembers the choice. Without a choice, the system setting
 * decides and is followed live.
 */

export type ColorMode = 'light' | 'dark';
export const COLOR_MODE_KEY = 'stargaze.colorMode';

function stored(): ColorMode | null {
  try {
    const value = localStorage.getItem(COLOR_MODE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function systemMode(): ColorMode {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function currentColorMode(): ColorMode {
  const attribute = document.documentElement.getAttribute('data-theme');
  return attribute === 'dark' || attribute === 'light' ? attribute : (stored() ?? systemMode());
}

function apply(mode: ColorMode) {
  document.documentElement.setAttribute('data-theme', mode);
}

export function ColorModeToggle() {
  const [mode, setMode] = useState<ColorMode>(currentColorMode);

  useEffect(() => {
    apply(mode);
  }, [mode]);

  // Follow the system setting until the user picks a mode.
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const follow = () => {
      if (stored() === null) setMode(systemMode());
    };
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);

  const dark = mode === 'dark';
  const next: ColorMode = dark ? 'light' : 'dark';
  // A switch (on = dark) with the current mode written beside it (decided 2026-12-18).
  return (
    <label class="flex cursor-pointer items-center gap-2 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label="Dark mode"
        onClick={() => {
          try {
            localStorage.setItem(COLOR_MODE_KEY, next);
          } catch {
            // Not remembered, but still switched.
          }
          setMode(next);
        }}
        class="relative h-5 w-9 shrink-0 rounded-full border border-border"
      >
        <span
          aria-hidden="true"
          class={`absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full bg-text transition-transform ${dark ? 'translate-x-4' : ''}`}
        />
      </button>
      <span aria-hidden="true">{dark ? 'Dark mode' : 'Light mode'}</span>
    </label>
  );
}
