// Pure helpers for the verification e-mail (used by src/services/firebaseService.js).

const TEXT = {
  'auth/too-many-requests': 'Çok sık istek gönderildi. Lütfen birkaç dakika bekleyip tekrar deneyin.',
  'auth/quota-exceeded': 'Günlük e-posta gönderim sınırı doldu. Lütfen daha sonra tekrar deneyin.',
  'auth/network-request-failed': 'Firebase\'e ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
  'auth/timeout': 'Firebase zamanında yanıt vermedi. Lütfen tekrar deneyin.',
  'auth/user-token-expired': 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.',
  'auth/invalid-user-token': 'Oturumunuz geçersiz. Lütfen tekrar giriş yapın.',
  'auth/requires-recent-login': 'Güvenlik için tekrar giriş yapmanız gerekiyor.',
  'auth/no-session': 'Oturum açılamadı. Lütfen tekrar giriş yapın.',
  'auth/user-not-found': 'Bu hesap bulunamadı. Lütfen tekrar kayıt olun.',
  'auth/user-disabled': 'Bu hesap devre dışı bırakılmış.',
  'auth/wrong-password': 'E-posta veya şifre hatalı.',
  'auth/invalid-credential': 'E-posta veya şifre hatalı.',
  'auth/invalid-login-credentials': 'E-posta veya şifre hatalı.',
  'auth/email-already-in-use': 'Bu e-posta adresi başka bir hesap tarafından kullanılıyor.',
  'auth/invalid-email': 'E-posta adresi geçersiz.',
  'auth/missing-email': 'Hesapta kayıtlı bir e-posta adresi yok.',
  'auth/invalid-recipient-email': 'E-posta bu adrese gönderilemiyor. Adresi kontrol edin.',
  'auth/invalid-sender': 'Firebase gönderen adresi ayarı hatalı.',
  'auth/invalid-message-payload': 'Firebase e-posta şablonu hatalı.',
  'auth/unauthorized-continue-uri': 'Bağlantı adresi Firebase\'de izinli değil.',
  'auth/operation-not-allowed': 'Bu işlem Firebase ayarlarında kapalı.',
};

/** Clear Turkish text that always ends with the error code. */
export function mailErrorText(err) {
  const code = String(err?.code || 'bilinmeyen-hata');
  return `${TEXT[code] || 'Doğrulama e-postası gönderilemedi. Lütfen tekrar deneyin.'} (Hata kodu: ${code})`;
}

/** True only when a mail service has accepted the request. */
export const wasMailSent = (res) => ['brevo', 'resend', 'custom', 'firebase'].includes(res?.sentVia) && !res.alreadyVerified;

/**
 * Where the link in the e-mail returns to: this site, if Firebase lists its domain as authorized.
 * Otherwise null, and Firebase uses its own default page. A plain http address (local development)
 * is skipped too, because the mail may be opened on another device.
 */
export function continueUrlFor(origin, authorizedDomains) {
  let site;
  try { site = new URL(origin); } catch { return null; }
  if (site.protocol !== 'https:' || !Array.isArray(authorizedDomains)) return null;
  const allowed = authorizedDomains.some((d) => site.hostname === d || site.hostname.endsWith(`.${d}`));
  return allowed ? `${site.origin}/app/` : null;
}
