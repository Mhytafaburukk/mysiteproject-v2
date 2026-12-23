// src/context/NavigationContext.js - In-App Stack & Screen Navigation (Preserves screenParams across goBack)
import React, { createContext, useContext, useState } from 'react';

const NavigationContext = createContext();

export const NavigationProvider = ({ children }) => {
  const [currentScreen, setCurrentScreen] = useState('Dashboard');
  const [history, setHistory] = useState([{ screen: 'Dashboard', params: {} }]);
  const [screenParams, setScreenParams] = useState({});
  const [tabTourDone, setTabTourDone] = useState(false);

  const navigate = (screenName, params = {}) => {
    const cleanParams = params && typeof params === 'object' ? params : {};
    setScreenParams(cleanParams);
    setHistory((prev) => [...prev, { screen: screenName, params: cleanParams }]);
    setCurrentScreen(screenName);
  };

  const goBack = () => {
    if (history.length > 1) {
      const nextHistory = [...history];
      nextHistory.pop(); // remove current
      const prevEntry = nextHistory[nextHistory.length - 1] || { screen: 'Dashboard', params: {} };
      const prevScreen = typeof prevEntry === 'string' ? prevEntry : prevEntry.screen;
      const prevParams = typeof prevEntry === 'object' && prevEntry.params ? prevEntry.params : {};
      setHistory(nextHistory);
      setScreenParams(prevParams);
      setCurrentScreen(prevScreen || 'Dashboard');
    } else {
      setScreenParams({});
      setCurrentScreen('Dashboard');
    }
  };

  const resetTo = (screenName, params = {}) => {
    const cleanParams = params && typeof params === 'object' ? params : {};
    setScreenParams(cleanParams);
    setHistory([{ screen: screenName, params: cleanParams }]);
    setCurrentScreen(screenName);
  };

  // Underlying screen to keep mounted while Pro overlay is open (preserves active scenario/chat state)
  let baseScreen = currentScreen;
  if (currentScreen === 'Pro') {
    for (let i = history.length - 2; i >= 0; i--) {
      const entry = history[i];
      const name = typeof entry === 'string' ? entry : entry?.screen;
      if (name && name !== 'Pro') {
        baseScreen = name;
        break;
      }
    }
    if (baseScreen === 'Pro') baseScreen = 'Dashboard';
  }

  return (
    <NavigationContext.Provider
      value={{
        currentScreen,
        baseScreen,
        screenParams,
        tabTourDone,
        setTabTourDone,
        navigate,
        goBack,
        resetTo,
        canGoBack: history.length > 1 && currentScreen !== 'Dashboard',
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
};

export const useNav = () => useContext(NavigationContext);
export default NavigationContext;
