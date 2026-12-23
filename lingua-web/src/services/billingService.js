// src/services/billingService.js - Real Google Play Billing v7 + Server-Verified Subscriptions
import { NativeModules, Platform } from 'react-native';
import { auth } from './firebase';
import FirebaseService from './firebaseService';
import Storage from './storage';

const { PlayBilling } = NativeModules;

export const PRO_PACKAGE_NAME = 'com.lingua.myvocabapp';
const PLAY_OFFERS_CACHE_KEY = '@lingua_play_offers_v1';

export const PRO_SUBSCRIPTION_SKUS = {
  monthly: 'lingua_pro_monthly',
  yearly: 'lingua_pro_yearly',
};

export const DEFAULT_PLAN_PRICES = {
  monthly: {
    sku: PRO_SUBSCRIPTION_SKUS.monthly,
    formattedPrice: '₺120',
    periodTr: '/ ay',
    periodEn: '/ mo',
  },
  yearly: {
    sku: PRO_SUBSCRIPTION_SKUS.yearly,
    formattedPrice: '₺1.080',
    periodTr: '/ yıl',
    periodEn: '/ yr',
    monthlyEquivalentTr: 'Aylık ₺90',
    monthlyEquivalentEn: '₺90 / mo',
    savingsPct: 25,
  },
};

function computeMonthlyEquivalent(formattedYearlyPrice = '', currency = 'TRY') {
  try {
    const str = String(formattedYearlyPrice || '').trim();
    const numericMatch = str.replace(/[^\d.,]/g, '');
    if (!numericMatch) return null;
    // Normalize locale thousand/decimal separators (e.g. 1.080,00 or 1,080.00 or 1080)
    let normalized = numericMatch;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
      normalized = normalized.replace(/,/g, '');
    } else {
      normalized = normalized.replace(',', '.');
    }
    const yearlyVal = Number(normalized);
    if (!Number.isFinite(yearlyVal) || yearlyVal <= 0) return null;
    const perMonth = yearlyVal / 12;
    const formattedPerMonth = Number.isInteger(perMonth) || Math.abs(perMonth - Math.round(perMonth)) < 0.05
      ? String(Math.round(perMonth))
      : perMonth.toFixed(2).replace('.', ',');
    const symbolMatch = str.match(/^[^\d\s]+|[^\d\s.,]+$/);
    const sym = currency === 'TRY' ? '₺' : (symbolMatch ? symbolMatch[0] : `${currency} `);
    return {
      tr: `Aylık ${sym}${formattedPerMonth}`,
      en: `${sym}${formattedPerMonth} / mo`,
    };
  } catch (_) {
    return null;
  }
}

function getProxyUrl() {
  return String(process.env.EXPO_PUBLIC_AI_PROXY_URL || '').trim().replace(/\/$/, '');
}

async function buildAuthHeaders() {
  const secret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (secret) headers['X-App-Secret'] = secret;
  try {
    if (!auth?.currentUser && FirebaseService?.ensureSignedInFirebaseAuth) {
      await FirebaseService.ensureSignedInFirebaseAuth();
    }
    if (auth?.currentUser && typeof auth.currentUser.getIdToken === 'function') {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
    }
  } catch (_) { }
  return headers;
}

const BillingService = {
  isSupported() {
    return Platform.OS === 'android' && Boolean(PlayBilling);
  },

  async getCachedSubscriptionOffers() {
    try {
      const cached = await Storage.get(PLAY_OFFERS_CACHE_KEY, null);
      if (cached?.monthly?.formattedPrice && cached?.yearly?.formattedPrice) {
        return {
          monthly: { ...DEFAULT_PLAN_PRICES.monthly, ...cached.monthly },
          yearly: { ...DEFAULT_PLAN_PRICES.yearly, ...cached.yearly },
        };
      }
    } catch (_) { }
    return {
      monthly: { ...DEFAULT_PLAN_PRICES.monthly, liveFromPlay: false },
      yearly: { ...DEFAULT_PLAN_PRICES.yearly, liveFromPlay: false },
    };
  },

  async fetchSubscriptionOffers() {
    const offers = await this.getCachedSubscriptionOffers();

    if (!this.isSupported()) return offers;

    try {
      const list = await Promise.race([
        PlayBilling.getSubscriptions([
          PRO_SUBSCRIPTION_SKUS.monthly,
          PRO_SUBSCRIPTION_SKUS.yearly,
        ]),
        new Promise((_, reject) => setTimeout(() => reject(new Error('billing_timeout')), 5000)),
      ]);
      let gotLive = false;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item?.productId === PRO_SUBSCRIPTION_SKUS.monthly && item.formattedPrice) {
            gotLive = true;
            offers.monthly = {
              ...offers.monthly,
              formattedPrice: item.formattedPrice,
              currency: item.priceCurrencyCode || 'TRY',
              offerToken: item.offerToken || '',
              liveFromPlay: true,
            };
          } else if (item?.productId === PRO_SUBSCRIPTION_SKUS.yearly && item.formattedPrice) {
            gotLive = true;
            const currency = item.priceCurrencyCode || 'TRY';
            const eq = computeMonthlyEquivalent(item.formattedPrice, currency);
            offers.yearly = {
              ...offers.yearly,
              formattedPrice: item.formattedPrice,
              currency,
              offerToken: item.offerToken || '',
              ...(eq ? { monthlyEquivalentTr: eq.tr, monthlyEquivalentEn: eq.en } : {}),
              liveFromPlay: true,
            };
          }
        }
      }
      if (gotLive) {
        Storage.set(PLAY_OFFERS_CACHE_KEY, offers).catch(() => { });
      }
    } catch (_) {
      // Fallback to cached live Play offers or KDV-inclusive default TRY prices
    }

    return offers;
  },

  async verifyPurchaseOnServer({ productId, purchaseToken, orderId, username }) {
    const proxyUrl = getProxyUrl();
    if (!proxyUrl) {
      return {
        ok: false,
        code: 'PROXY_NOT_CONFIGURED',
        error: 'Doğrulama sunucusu yapılandırılmamış. Lütfen daha sonra tekrar deneyin.',
      };
    }
    try {
      const headers = await buildAuthHeaders();
      if (!headers.Authorization) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Satın almayı doğrulamak için oturum açık olmalıdır.',
        };
      }
      const res = await fetch(`${proxyUrl}/api/billing/google/verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          packageName: PRO_PACKAGE_NAME,
          productId,
          purchaseToken,
          orderId,
          username: username || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.subscription) {
        return { ok: true, verified: true, subscription: data.subscription };
      }
      return {
        ok: false,
        code: data?.code || `HTTP_${res.status}`,
        error: data?.error || 'Satın alma sunucu tarafından doğrulanamadı.',
      };
    } catch (err) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: 'Sunucuya bağlanılamadı. Satın almanız Google Play hesabınızda güvende; internet bağlantısı sonrası "Satın Alımları Geri Yükle" ile aktif edebilirsiniz.',
      };
    }
  },

  async fetchServerSubscriptionStatus() {
    const proxyUrl = getProxyUrl();
    if (!proxyUrl) return null;
    try {
      const headers = await buildAuthHeaders();
      if (!headers.Authorization) return null;
      const res = await fetch(`${proxyUrl}/api/billing/subscription/status`, {
        method: 'GET',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.subscription) {
        return data.subscription;
      }
    } catch (_) { }
    return null;
  },

  async purchasePlan(plan = 'yearly', username = '') {
    const sku = plan === 'monthly' ? PRO_SUBSCRIPTION_SKUS.monthly : PRO_SUBSCRIPTION_SKUS.yearly;
    if (!this.isSupported()) {
      return {
        ok: false,
        code: 'UNSUPPORTED_PLATFORM',
        // [web]
        error: Platform.OS === 'web'
          ? 'Satın alma web sitesinde yapılamaz. Lingua Pro’yu Android uygulamasından aynı hesapla satın alın; Pro üyeliğiniz burada da otomatik açılır.'
          : 'Google Play ödeme sistemi yalnızca Android cihazlarda çalışır.',
      };
    }

    if (!auth?.currentUser && FirebaseService?.ensureSignedInFirebaseAuth) {
      await FirebaseService.ensureSignedInFirebaseAuth(username ? { username } : null);
    }
    const firebaseUid = String(auth?.currentUser?.uid || '').trim();
    if (!firebaseUid) {
      return {
        ok: false,
        code: 'AUTH_REQUIRED',
        error: 'Abonelik satın almak için lütfen hesabınızla oturum açın.',
      };
    }

    try {
      // Bind purchase cryptographically to Firebase UID via obfuscatedExternalAccountId
      const result = await PlayBilling.purchaseSubscription(sku, firebaseUid);
      if (result?.pending) {
        return {
          ok: false,
          pending: true,
          code: 'PURCHASE_PENDING',
          error: 'Ödemeniz Google Play tarafından onay bekliyor. Onaylandığında Pro otomatik aktifleşecektir.',
        };
      }
      if (result?.purchased && result?.purchaseToken) {
        const verification = await this.verifyPurchaseOnServer({
          productId: result.productId || sku,
          purchaseToken: result.purchaseToken,
          orderId: result.orderId || '',
          username,
        });
        if (!verification.ok || !verification.subscription) {
          return {
            ok: false,
            code: verification.code || 'VERIFICATION_FAILED',
            error: verification.error || 'Satın alma doğrulaması başarısız oldu.',
          };
        }
        return {
          ok: Boolean(verification.subscription.isPro),
          plan: verification.subscription.proPlan || (sku === PRO_SUBSCRIPTION_SKUS.monthly ? 'monthly' : 'yearly'),
          productId: verification.subscription.productId || sku,
          subscription: verification.subscription,
          error: verification.subscription.isPro ? '' : 'Abonelik şu anda aktif görünmüyor.',
        };
      }
      return {
        ok: false,
        code: 'INCOMPLETE_PURCHASE',
        error: 'Satın alma tamamlanamadı.',
      };
    } catch (err) {
      const code = String(err?.code || 'BILLING_ERROR');
      const rawMsg = String(err?.message || 'Google Play ödeme işlemi başlatılamadı.');
      return {
        ok: false,
        canceled: code === 'USER_CANCELED',
        code,
        error: rawMsg,
      };
    }
  },

  async restoreSubscriptions(username = '') {
    if (Platform.OS === 'web') { // [web] ask the server, there is no Play Store on this device
      const subscription = await this.fetchServerSubscriptionStatus();
      if (!subscription) return { ok: false, restored: false, error: 'Abonelik durumu alınamadı. Lütfen tekrar deneyin.' };
      return {
        ok: true,
        restored: Boolean(subscription.isPro),
        plan: subscription.proPlan || 'yearly',
        subscription,
      };
    }
    if (!this.isSupported()) {
      return { ok: false, restored: false, error: 'Google Play geri yükleme yalnızca Android cihazlarda çalışır.' };
    }
    try {
      const purchases = await PlayBilling.restorePurchases();
      const proxyUrl = getProxyUrl();
      if (!proxyUrl) {
        return {
          ok: false,
          restored: false,
          error: 'Doğrulama sunucusu yapılandırılmamış.',
        };
      }
      const headers = await buildAuthHeaders();
      if (!headers.Authorization) {
        return { ok: false, restored: false, error: 'Geri yükleme için oturum açmanız gerekiyor.' };
      }

      const res = await fetch(`${proxyUrl}/api/billing/google/restore`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          purchases: Array.isArray(purchases) ? purchases : [],
          username: username || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.restored && data?.subscription) {
        return {
          ok: true,
          restored: true,
          plan: data.subscription.proPlan || 'yearly',
          subscription: data.subscription,
        };
      }
      return {
        ok: true,
        restored: false,
        subscription: data?.subscription || null,
      };
    } catch (err) {
      return {
        ok: false,
        restored: false,
        error: String(err?.message || 'Abonelikler kontrol edilemedi.'),
      };
    }
  },
};

export default BillingService;
