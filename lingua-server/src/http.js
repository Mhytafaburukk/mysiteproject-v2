// Small helpers shared by the routes.
class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    Object.assign(this, { status, code, extra });
  }
}

/** Lets async handlers throw. */
const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

// Render sits behind Cloudflare, which sets this header itself; a visitor cannot choose it.
const clientIp = (req) => String(req.get('cf-connecting-ip') || req.ip || 'unknown');

const text = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Handles are compared without case, spaces and separators, so look-alikes count as the same name. */
const nameKey = (value) => String(value || '').normalize('NFKC').trim().replace(/İ/g, 'I').replace(/ı/g, 'i').toLowerCase().replace(/[\s_.-]+/g, '');

module.exports = { ApiError, clientIp, nameKey, route, text };
