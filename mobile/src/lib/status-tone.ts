import { useSyncExternalStore } from 'react';

/** Screens that start on the night sky (the phone Home) ask for a light status bar here; the root
 *  layout's <StatusBar> reads it, so a re-render there can't flip the clock back to dark. */
let night = 0;
const listeners = new Set<() => void>();

export function holdNightStatusBar(): () => void {
  night += 1;
  listeners.forEach((l) => l());
  return () => { night = Math.max(0, night - 1); listeners.forEach((l) => l()); };
}

export function useNightStatusBar(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => night > 0, () => false);
}
