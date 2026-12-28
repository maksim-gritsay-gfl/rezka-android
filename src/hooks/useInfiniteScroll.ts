import { useEffect, useRef } from 'react';

export function useInfiniteScroll(enabled: boolean, load: () => void | Promise<void>) {
  const sentinel = useRef<HTMLDivElement>(null);
  const loadRef = useRef(load);
  const inFlight = useRef(false);
  loadRef.current = load;

  useEffect(() => {
    const target = sentinel.current;
    if (!enabled || !target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !inFlight.current) {
        inFlight.current = true;
        Promise.resolve(loadRef.current()).finally(() => { inFlight.current = false; });
      }
    }, { root: document.querySelector<HTMLElement>('.main-scroll'), rootMargin: '600px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [enabled]);

  return sentinel;
}
