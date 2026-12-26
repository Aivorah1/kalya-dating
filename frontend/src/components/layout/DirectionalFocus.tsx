'use client';

import { useEffect } from 'react';

export default function DirectionalFocus() {
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey ||
          !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
      const current = document.activeElement;
      if (current?.matches('input,textarea,select,[contenteditable=true]')) return;
      const scope = document.querySelector('dialog[open]') || document;
      const items = Array.from(scope.querySelectorAll<HTMLElement>('a[href],button,input,textarea,select,summary,[tabindex]'))
        .filter(el=>el.tabIndex>=0 && !el.matches(':disabled') && el.getClientRects().length && el!==current);
      let best = items[0];
      if (current && current !== document.body) {
        const rect = current.getBoundingClientRect();
        const horizontal = ['ArrowLeft','ArrowRight'].includes(event.key);
        const sign = ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1;
        let nearest = Infinity;
        for (const el of items) {
          const node = el.getBoundingClientRect();
          const x = (node.left+node.right-rect.left-rect.right)/2;
          const y = (node.top+node.bottom-rect.top-rect.bottom)/2;
          const ahead = sign*(horizontal ? x : y);
          const score = ahead + Math.abs(horizontal ? y : x)*3;
          if (ahead > 1 && score < nearest) { nearest = score; best = el; }
        }
        if (!Number.isFinite(nearest)) return;
      }
      if (best) { event.preventDefault(); best.focus(); best.scrollIntoView({block:'nearest'}); }
    };
    window.addEventListener('keydown',move);
    return () => window.removeEventListener('keydown',move);
  },[]);
  return null;
}
