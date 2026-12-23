// Browser version of NavigationContext: same API, backed by window.history so that the
// Back button, refresh and shared links work.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fromHash, stackFor, toHash } from '../../web/lib/navHash.mjs';

const NavigationContext = createContext();

export const NavigationProvider = ({ children }) => {
  const [stack, setStack] = useState(() => stackFor(fromHash(window.location.hash)));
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
    window.history[replace ? 'replaceState' : 'pushState'](state, '', toHash(top.screen, top.params));
  }, []);

  useEffect(() => {
    // Keep the depth across a refresh: earlier entries of this tab are still reachable.
    const depth = Number(window.history.state?.depth || 0);
    const state = { id: `${Date.now()}_${Math.random()}`, depth };
    stacks.current.set(state.id, current.current);
    const top = current.current[current.current.length - 1];
    window.history.replaceState(state, '', toHash(top.screen, top.params));

    const onPop = (event) => {
      apply(stacks.current.get(event.state?.id) || stackFor(fromHash(window.location.hash)));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [apply]);

  const navigate = useCallback((screen, params = {}) => {
    const next = [...current.current, { screen, params: params && typeof params === 'object' ? params : {} }];
    record(next, false);
    apply(next);
  }, [apply, record]);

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
  const baseScreen = currentScreen === 'Pro'
    ? ([...stack].reverse().find((entry) => entry.screen !== 'Pro')?.screen || 'Dashboard')
    : currentScreen;

  const value = useMemo(() => ({
    currentScreen,
    baseScreen,
    screenParams: top.params,
    tabTourDone,
    setTabTourDone,
    navigate,
    goBack,
    resetTo,
    canGoBack: stack.length > 1 && currentScreen !== 'Dashboard',
  }), [currentScreen, baseScreen, top, tabTourDone, stack.length, navigate, goBack, resetTo]);

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
};

export const useNav = () => useContext(NavigationContext);
export default NavigationContext;
