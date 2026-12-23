// [web] Real browser width. react-native's Dimensions are still capped to the phone column
// (web/setup.js) for screens that have no desktop layout yet.
import { useLayoutEffect, useSyncExternalStore } from 'react';

const wide = window.matchMedia('(min-width: 900px)');
const subscribe = (onChange) => {
  wide.addEventListener('change', onChange);
  return () => wide.removeEventListener('change', onChange);
};

export const useIsDesktop = () => useSyncExternalStore(subscribe, () => wide.matches);

/** While the calling component is mounted, the page fills the window instead of the phone column. */
let fullPages = 0;
export function useFullPage() {
  useLayoutEffect(() => {
    fullPages += 1;
    document.documentElement.classList.add('full-page');
    return () => {
      fullPages -= 1;
      if (fullPages === 0) document.documentElement.classList.remove('full-page');
    };
  }, []);
}
