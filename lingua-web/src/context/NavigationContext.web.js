// Browser version of NavigationContext: same API, backed by window.history so that the
// Back button, refresh and shared links work.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fromUrl, stackFor, toPath } from '../../web/lib/routes.mjs';

const NavigationContext = createContext();

// The page area scrolls inside #page (desktop); remember where each history entry was.
const scrolls = new Map();
const page = () => document.getElementById('page');
const keepScroll = () => { if (page()) scrolls.set(window.history.state?.id, page().scrollTop); };
const restoreScroll = (id) => {
  const top = scrolls.get(id) || 0;
  let tries = 0;
  const attempt = () => { // lists may need a moment to become tall enough again
    if (page()) page().scrollTop = top;
    if (page() && page().scrollTop < top && (tries += 1) < 20) setTimeout(attempt, 50);
  };
  requestAnimationFrame(attempt);
};

export const NavigationProvider = ({ children }) => {
  const [stack, setStack] = useState(() => stackFor(fromUrl(window.location.pathname, window.location.hash)));
  const [tabTourDone, setTabTourDone] = useState(false);
  const stacks = useRef(new Map()); // history id -> full in-memory stack
  const current = useRef(stack);

  const apply = useCallback((next) => {
    current.current = next;
    setStack(next);
  }, []);

  const record = useCallback((next, replace) => {
    const depth = Number(window.history.state?.depth || 0);
    const state = { id: `${Date.now()}_${Math.random()}`, depth: replace ? 0 : depth + 1 };
    const top = next[next.length - 1];
    stacks.current.set(state.id, next);
    window.history[replace ? 'replaceState' : 'pushState'](state, '', toPath(top.screen, top.params));
  }, []);

  useEffect(() => {
    // Keep the depth across a refresh: earlier entries of this tab are still reachable.
    const depth = Number(window.history.state?.depth || 0);
    const state = { id: `${Date.now()}_${Math.random()}`, depth };
    stacks.current.set(state.id, current.current);
    const top = current.current[current.current.length - 1];
    window.history.replaceState(state, '', toPath(top.screen, top.params));

    const onPop = (event) => {
      restoreScroll(event.state?.id);
      const known = stacks.current.get(event.state?.id);
      if (known) return apply(known);
      const next = stackFor(fromUrl(window.location.pathname, window.location.hash));
      if (!event.state) { // an old "#/Screen" link typed into the address bar
        const { screen, params } = next[next.length - 1];
        const state = { id: `${Date.now()}_${Math.random()}`, depth: 1 };
        stacks.current.set(state.id, next);
        window.history.replaceState(state, '', toPath(screen, params));
      }
      return apply(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [apply]);

  const navigate = useCallback((screen, params = {}) => {
    const entry = { screen, params: params && typeof params === 'object' ? params : {} };
    const samePage = toPath(screen, entry.params) === window.location.pathname;
    keepScroll();
    if (samePage) { // a click on the open page must not fill the Back button with copies
      const next = [...current.current.slice(0, -1), entry];
      const state = window.history.state;
      if (state?.id) stacks.current.set(state.id, next);
      apply(next);
      return;
    }
    const next = [...current.current, entry];
    record(next, false);
    apply(next);
    restoreScroll(null);
  }, [apply, record]);

  /** Changes the address of the open page without a new history entry. */
  const replaceParams = useCallback((params = {}) => {
    const { screen } = current.current[current.current.length - 1];
    const next = [...current.current.slice(0, -1), { screen, params }];
    const state = window.history.state;
    if (state?.id) stacks.current.set(state.id, next);
    window.history.replaceState(state, '', toPath(screen, params));
    apply(next);
  }, [apply]);

  const resetTo = useCallback((screen, params = {}) => {
    const next = [{ screen, params: params && typeof params === 'object' ? params : {} }];
    record(next, true);
    apply(next);
  }, [apply, record]);

  const goBack = useCallback(() => {
    if (Number(window.history.state?.depth || 0) > 0) window.history.back();
    else resetTo('Dashboard');
  }, [resetTo]);

  const top = stack[stack.length - 1];
  const currentScreen = top.screen;
  // Screen kept mounted underneath the Pro overlay.
  const base = [...stack].reverse().find((entry) => entry.screen !== 'Pro') || { screen: 'Dashboard', params: {} };
  const baseScreen = base.screen;

  const value = useMemo(() => ({
    currentScreen,
    baseScreen,
    baseParams: base.params,
    screenParams: top.params,
    tabTourDone,
    setTabTourDone,
    navigate,
    replaceParams,
    goBack,
    resetTo,
    canGoBack: stack.length > 1 && currentScreen !== 'Dashboard',
  }), [currentScreen, baseScreen, base.params, top, tabTourDone, stack.length, navigate, replaceParams, goBack, resetTo]);

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
};

/** Gives the page kept under Pro its own address parameters, not those of the Pro page. */
export function BaseNavigation({ children }) {
  const nav = useContext(NavigationContext);
  const value = useMemo(() => ({ ...nav, currentScreen: nav.baseScreen, screenParams: nav.baseParams, covered: nav.currentScreen === 'Pro' }), [nav]);
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export const useNav = () => useContext(NavigationContext);
export default NavigationContext;
