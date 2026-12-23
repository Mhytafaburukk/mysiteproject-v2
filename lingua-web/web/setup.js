// Browser fixes that must run before any screen module is evaluated.
import { Alert, Dimensions } from 'react-native';
import { showDialog } from './lib/dialog';
import './lib/mailLink'; // reads and hides a link from an e-mail before the router sees the address

export const MAX_APP_WIDTH = 520; // keep in sync with public/index.html

// Screens are phone layouts: on wide windows they live in a centred column, so sizes
// derived from the window must see the column's width.
const readDimensions = Dimensions.get.bind(Dimensions);
Dimensions.get = (name) => {
  const value = readDimensions(name);
  return name === 'window' && value.width > MAX_APP_WIDTH ? { ...value, width: MAX_APP_WIDTH } : value;
};
const subscribe = Dimensions.addEventListener.bind(Dimensions);
Dimensions.addEventListener = (type, listener) =>
  subscribe(type, () => listener({ window: Dimensions.get('window'), screen: Dimensions.get('screen') }));

// Alert is a no-op in react-native-web; errors would otherwise be invisible.
Alert.alert = showDialog;
