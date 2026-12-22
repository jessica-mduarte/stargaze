import { useEffect, useState } from 'preact/hooks';
import { readStored, store } from '../stored';
import { Switch } from './switch';

/*
 * Light and dark mode. `theme-init.js` sets `data-theme` on <html> before the app loads;
 * this toggle flips it and remembers the choice. Without a choice, the system setting
 * decides and is followed live.
 */

export type ColorMode = 'light' | 'dark';
export const COLOR_MODE_KEY = 'stargaze.colorMode';

function stored(): ColorMode | null {
  const value = readStored(COLOR_MODE_KEY);
  return value === 'light' || value === 'dark' ? value : null;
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
      <Switch
        label="Dark mode"
        on={dark}
        toggle={() => {
          store(COLOR_MODE_KEY, next);
          setMode(next);
        }}
      />
      <span aria-hidden="true">{dark ? 'Dark mode' : 'Light mode'}</span>
    </label>
  );
}
