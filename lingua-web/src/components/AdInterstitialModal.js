// src/components/AdInterstitialModal.js - Triggers Real Native Google AdMob Full-Screen Interstitial Ad (5-Minute Cooldown)
import { useEffect, useRef } from 'react';
import AdService from '../services/adService';

const AD_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes between interstitial ads
let lastAdTimestampMs = Date.now();

export default function AdInterstitialModal({
  visible,
  isPro = false,
  onClose,
}) {
  const showingRef = useRef(false);

  // Preload native full-screen Google AdMob interstitial as soon as screen mounts for Free users
  useEffect(() => {
    if (!isPro) {
      AdService.preloadInterstitial();
    }
  }, [isPro]);

  // When exercise finishes (visible=true), only show ad if 5+ minutes have passed since app start / last ad
  useEffect(() => {
    if (!visible) {
      showingRef.current = false;
      return;
    }
    if (isPro || Date.now() - lastAdTimestampMs < AD_COOLDOWN_MS) {
      if (onClose) onClose();
      return;
    }
    if (showingRef.current) return;
    showingRef.current = true;
    lastAdTimestampMs = Date.now();

    let mounted = true;
    AdService.showInterstitial().finally(() => {
      showingRef.current = false;
      if (mounted && onClose) {
        onClose();
      }
    });

    return () => {
      mounted = false;
    };
  }, [visible, isPro]);

  return null;
}
