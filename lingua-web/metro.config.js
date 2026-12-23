// Web build: native Expo packages are swapped for browser implementations in web/shims.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shim = (name) => path.join(__dirname, 'web', 'shims', name);

const SHIMS = {
  'expo-file-system': shim('fileSystem.js'),
  'expo-file-system/legacy': shim('fileSystem.js'),
  'expo-image-picker': shim('imagePicker.js'),
  'expo-notifications': shim('notifications.js'),
  '@react-native-async-storage/async-storage': shim('asyncStorage.js'),
  '@expo/vector-icons': shim('vectorIcons.js'),
};

const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web') {
    if (SHIMS[moduleName]) return { type: 'sourceFile', filePath: SHIMS[moduleName] };
    // The audio shim itself wraps the real expo-audio.
    if (moduleName === 'expo-audio' && context.originModulePath !== shim('audio.js')) {
      return { type: 'sourceFile', filePath: shim('audio.js') };
    }
  }
  return (defaultResolve || context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
