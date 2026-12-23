// src/services/firebase.js - Firebase Initialization for VocabApp
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, initializeAuth, getReactNativePersistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const firebaseConfig = {
  apiKey: "AIzaSyBiXolVCSeIhNGP3fMDst_VqdQNvoV0ZCs",
  authDomain: "linguaweb-16d32.firebaseapp.com",
  projectId: "linguaweb-16d32",
  storageBucket: "linguaweb-16d32.firebasestorage.app",
  messagingSenderId: "487804717818",
  appId: "1:487804717818:web:63c30d4af10dabf2eb5743",
  measurementId: "G-MLEE8DY2SS"
};

// Initialize Firebase with persistent React Native AsyncStorage Auth
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app);
let authInstance;
try {
  authInstance = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch (_) {
  authInstance = getAuth(app);
}
export const auth = authInstance;

export default app;

