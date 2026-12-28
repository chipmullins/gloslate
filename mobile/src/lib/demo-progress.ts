import { useSyncExternalStore } from 'react';

/**
 * Which demo-guide steps the visitor has actually done. Screens report real
 * actions with markDemo(); it only records anything once the guide has opened
 * for a demo user (website only), so for everyone else it does nothing.
 */
export type DemoStep = 'confirm' | 'chart' | 'statement' | 'paid-for' | 'settle' | 'activity' | 'recap' | 'how';

const KEY = (id: string) => `gloslate.demoDone.${id}`;
let userId = '';
let done: ReadonlySet<DemoStep> = new Set();
const listeners = new Set<() => void>();

function read(id: string): DemoStep[] {
  try { return JSON.parse(globalThis.localStorage?.getItem(KEY(id)) ?? '[]'); } catch { return []; }
}

/** The guide calls this for the signed-in demo user; until then markDemo is a no-op. */
export function trackDemo(id: string) {
  if (id === userId) return;
  userId = id;
  done = new Set(read(id));
}

/** In a demo the made-up people answer in a few seconds, so screens look for news more often. */
export const isDemo = () => userId !== '';

export function markDemo(step: DemoStep) {
  if (!userId || done.has(step)) return;
  done = new Set([...done, step]);
  try { globalThis.localStorage?.setItem(KEY(userId), JSON.stringify([...done])); } catch { /* memory only */ }
  listeners.forEach((l) => l());
}

export function useDemoDone(): ReadonlySet<DemoStep> {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => done, () => done);
}
