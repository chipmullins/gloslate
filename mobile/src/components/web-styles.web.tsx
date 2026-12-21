import { useEffect } from 'react';

import { HT } from '@/constants/theme';

const TAPPABLE = ['button', 'link', 'tab', 'radio', 'checkbox', 'switch', 'menuitem'].map((r) => `[role="${r}"]`);

/**
 * The website only: what a mouse and a keyboard expect. Anything you can tap
 * darkens a touch under the pointer; keyboard focus gets a clear ring (plum
 * inside, amber outside, so it shows on light and night surfaces); text
 * selection and scrollbars wear the app's colors.
 */
export function WebStyles() {
  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById('gloslate-web-styles')) return;
    const el = document.createElement('style');
    el.id = 'gloslate-web-styles';
    el.textContent = `
      @media (hover: hover) {
        ${TAPPABLE.join(', ')} { transition: filter 140ms ease, box-shadow 140ms ease; }
        ${TAPPABLE.map((s) => `${s}:not([aria-disabled="true"]):hover`).join(', ')} { filter: brightness(0.96); }
      }
      @media (prefers-reduced-motion: reduce) { ${TAPPABLE.join(', ')} { transition: none; } }
      ${TAPPABLE.map((s) => `${s}:focus-visible`).join(', ')}, input:focus-visible, textarea:focus-visible {
        outline: 2px solid ${HT.color.brand}; outline-offset: 2px; box-shadow: 0 0 0 5px ${HT.color.glow}99;
      }
      ::selection { background: ${HT.color.brandTint}; color: ${HT.color.ink}; }
      * { scrollbar-width: thin; scrollbar-color: ${HT.color.chipBorder} transparent; }
      ::-webkit-scrollbar { width: 10px; height: 10px; }
      ::-webkit-scrollbar-thumb { background: ${HT.color.chipBorder}; border-radius: 10px; border: 3px solid transparent; background-clip: content-box; }
      ::-webkit-scrollbar-track { background: transparent; }
    `;
    document.head.appendChild(el);
  }, []);
  return null;
}
