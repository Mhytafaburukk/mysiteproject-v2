const crypto = require('node:crypto');

/** Keyed hash: without HASH_SECRET, a leaked database does not allow guessing 6-digit codes. */
const hmac = (secret, ...parts) => crypto.createHmac('sha256', secret).update(JSON.stringify(parts)).digest('hex');
const sameHash = (a, b) => {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};
const randomId = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const randomCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

module.exports = { hmac, randomCode, randomId, sameHash };
