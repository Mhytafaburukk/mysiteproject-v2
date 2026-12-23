// src/services/firebase.js - Firebase Initialization for VocabApp
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, initializeAuth, getReactNativePersistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const firebaseConfig = {
  apiKey: "AIzaSyBcLQJMCnenas37zSm8cQyUxJpbr7YClxw",
  authDomain: "vocabsite-2a313.firebaseapp.com",
  projectId: "vocabsite-2a313",
  storageBucket: "vocabsite-2a313.firebasestorage.app",
  messagingSenderId: "823304712611",
  appId: "1:823304712611:web:693d49ee8343fc908a2a16",
  measurementId: "G-KF1Y3G1Z6R"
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

