// src/services/adService.js - Native Google AdMob + Google UMP Consent SDK Bridge
import { NativeModules, Platform } from 'react-native';

export const ADMOB_CONFIG = {
  // Google Resmi Test App ID'leri (Canlıya alırken gerçek AdMob App/Unit ID'leri ile değiştirin)
  ANDROID_APP_ID: 'ca-app-pub-3940256099942544~3347511713',
  IOS_APP_ID: 'ca-app-pub-3940256099942544~1458002511',
  ANDROID_INTERSTITIAL_UNIT_ID: 'ca-app-pub-3940256099942544/1033173712',
  IOS_INTERSTITIAL_UNIT_ID: 'ca-app-pub-3940256099942544/4411468910',
};

const { AdMobNative } = NativeModules;

let cachedConsentState = {
  checked: false,
  canRequestAds: true,
  privacyOptionsRequired: false,
  consentStatus: 'UNKNOWN',
};

export const AdService = {
  getInterstitialUnitId() {
    return Platform.OS === 'ios'
      ? ADMOB_CONFIG.IOS_INTERSTITIAL_UNIT_ID
      : ADMOB_CONFIG.ANDROID_INTERSTITIAL_UNIT_ID;
  },

  /**
   * Google UMP (User Messaging Platform) rıza bilgisini günceller ve gerekirse (EEA/UK) formu gösterir.
   */
  async requestConsent() {
    try {
      if (AdMobNative && typeof AdMobNative.requestConsentInfoUpdate === 'function') {
        const res = await AdMobNative.requestConsentInfoUpdate();
        cachedConsentState = {
          checked: true,
          canRequestAds: Boolean(res?.canRequestAds),
          privacyOptionsRequired: Boolean(res?.privacyOptionsRequired),
          consentStatus: String(res?.consentStatus || 'UNKNOWN'),
          error: res?.error || res?.formError || null,
        };
        return cachedConsentState;
      }
    } catch (err) {
      cachedConsentState = {
        ...cachedConsentState,
        checked: true,
        error: err?.message || 'UMP unavailable',
      };
    }
    return cachedConsentState;
  },

  async getConsentStatus() {
    try {
      if (AdMobNative && typeof AdMobNative.getConsentStatus === 'function') {
        const res = await AdMobNative.getConsentStatus();
        cachedConsentState = {
          checked: true,
          canRequestAds: Boolean(res?.canRequestAds),
          privacyOptionsRequired: Boolean(res?.privacyOptionsRequired),
          consentStatus: String(res?.consentStatus || 'UNKNOWN'),
        };
        return cachedConsentState;
      }
    } catch (_) {}
    return cachedConsentState;
  },

  async showPrivacyOptionsForm() {
    try {
      if (AdMobNative && typeof AdMobNative.showPrivacyOptionsForm === 'function') {
        const res = await AdMobNative.showPrivacyOptionsForm();
        cachedConsentState = {
          ...cachedConsentState,
          checked: true,
          canRequestAds: res?.canRequestAds !== undefined ? Boolean(res.canRequestAds) : cachedConsentState.canRequestAds,
          privacyOptionsRequired:
            res?.privacyOptionsRequired !== undefined
              ? Boolean(res.privacyOptionsRequired)
              : cachedConsentState.privacyOptionsRequired,
          consentStatus: String(res?.consentStatus || cachedConsentState.consentStatus),
        };
        return {
          shown: Boolean(res?.shown),
          ...cachedConsentState,
          error: res?.error || null,
        };
      }
    } catch (err) {
      return { shown: false, error: err?.message || 'Gizlilik formu açılamadı.' };
    }
    return {
      shown: false,
      notApplicable: true,
      message: 'Bölgenizde ek reklam rıza formu gerekmiyor veya cihaz desteği mevcut değil.',
    };
  },

  preloadInterstitial() {
    try {
      if (cachedConsentState.checked && !cachedConsentState.canRequestAds) return;
      if (AdMobNative && typeof AdMobNative.preloadInterstitial === 'function') {
        AdMobNative.preloadInterstitial(this.getInterstitialUnitId());
      }
    } catch (_) {}
  },

  async showInterstitial() {
    try {
      if (cachedConsentState.checked && !cachedConsentState.canRequestAds) return false;
      if (AdMobNative && typeof AdMobNative.showInterstitial === 'function') {
        return await AdMobNative.showInterstitial(this.getInterstitialUnitId());
      }
    } catch (_) {}
    return false;
  },
};

export default AdService;
