import { useEffect, useRef } from 'react';
import { isTouch } from '../core/device';
import { focus } from '../core/focus';

export function useInitialFocus(ready: boolean, id: string) {
  const openedAt = useRef(Date.now());
  const done = useRef(Boolean(document.documentElement.dataset.restoringFocus));

  useEffect(() => {
    const shell = document.querySelector<HTMLElement>('.app-shell');
    if (isTouch || !ready || done.current || shell?.dataset.interactionBlocked === 'true') return;
    done.current = true;
    if (document.documentElement.dataset.restoringFocus) return;
    if (Number(document.documentElement.dataset.remoteInputAt || 0) <= openedAt.current) {
      const main = document.querySelector('.main-scroll');
      if (main) main.scrollTop = 0;
      focus(id);
    }
  }, [ready, id]);
}
