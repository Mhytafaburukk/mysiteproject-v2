// server/emailValidator.js - Email Syntax, Typo, Disposable Domain & Live DNS MX Verification
const dns = require('node:dns');

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  '10minutemail.com',
  '10minutemail.net',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'guerrillamail.com',
  'guerrillamail.info',
  'guerrillamail.net',
  'sharklasers.com',
  'grr.la',
  'yopmail.com',
  'yopmail.fr',
  'getnada.com',
  'nada.email',
  'trashmail.com',
  'trashmail.net',
  'throwawaymail.com',
  'maildrop.cc',
  'dispostable.com',
  'fakeinbox.com',
  'mintemail.com',
  'emailondeck.com',
  'mohmal.com',
  'tempr.email',
  'discard.email',
  'burnermail.io',
  'inboxkitten.com',
]);

const TYPO_MAP = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotnail.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yhaoo.com': 'yahoo.com',
  'icloud.co': 'icloud.com',
  'icoud.com': 'icloud.com',
};

function withTimeout(promise, ms = 4000) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('DNS lookup timed out');
      err.code = 'ETIMEOUT';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function validateEmailAddress(
  rawEmail,
  {
    resolveMx = (d) => dns.promises.resolveMx(d),
    resolve4 = (d) => dns.promises.resolve4(d),
    timeoutMs = 4000,
  } = {}
) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return {
      valid: false,
      code: 'INVALID_FORMAT',
      error: 'Geçerli bir e-posta adresi formatı girin.',
    };
  }

  const parts = email.split('@');
  const local = parts[0] || '';
  const domain = parts[1] || '';
  if (!local || local.length > 64 || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return {
      valid: false,
      code: 'INVALID_FORMAT',
      error: 'Geçerli bir e-posta adresi formatı girin.',
    };
  }

  if (TYPO_MAP[domain]) {
    const suggested = `${local}@${TYPO_MAP[domain]}`;
    return {
      valid: false,
      code: 'DOMAIN_TYPO',
      suggestedEmail: suggested,
      error: `Alan adı hatalı görünüyor. "${suggested}" adresini mi demek istediniz?`,
    };
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      valid: false,
      code: 'DISPOSABLE_EMAIL',
      error: 'Geçici / tek kullanımlık e-posta adresleri kabul edilmiyor. Gerçek bir e-posta adresi girin.',
    };
  }

  try {
    const mxRecords = await withTimeout(resolveMx(domain), timeoutMs);
    const validMx = Array.isArray(mxRecords)
      ? mxRecords.filter((r) => r && typeof r.exchange === 'string' && r.exchange.trim() && r.exchange.trim() !== '.')
      : [];
    if (validMx.length === 0) {
      return {
        valid: false,
        code: 'NO_MAIL_SERVER',
        error: 'Bu e-posta alan adının aktif bir posta sunucusu (MX) bulunamadı.',
      };
    }
    return { valid: true, email, domain, mxCount: validMx.length };
  } catch (err) {
    const code = String(err?.code || '');
    if (code === 'ENOTFOUND' || code === 'NXDOMAIN' || code === 'EREFUSED') {
      return {
        valid: false,
        code: 'DOMAIN_NOT_FOUND',
        error: 'Girdiğiniz e-posta alan adı bulunamadı. Lütfen gerçek bir e-posta adresi girin.',
      };
    }
    if (code === 'ENODATA') {
      try {
        const aRecords = await withTimeout(resolve4(domain), timeoutMs);
        if (Array.isArray(aRecords) && aRecords.length > 0) {
          return { valid: true, email, domain, mxCount: 0, fallbackA: true };
        }
      } catch (_) {}
      return {
        valid: false,
        code: 'NO_MAIL_SERVER',
        error: 'Bu e-posta alan adına mail teslim edilemiyor (MX kaydı yok).',
      };
    }
    // Fail open on transient server DNS timeout so valid users aren't blocked by network glitches
    return { valid: true, email, domain, skippedDns: true };
  }
}

module.exports = {
  DISPOSABLE_DOMAINS,
  TYPO_MAP,
  validateEmailAddress,
};
