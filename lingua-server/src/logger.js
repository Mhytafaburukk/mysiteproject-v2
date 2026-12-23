// JSON logs. Request bodies, query strings and headers are never logged, and as a second
// barrier every field passes through redact().
const crypto = require('node:crypto');

const SECRET_FIELD = /pass|token|secret|otp|grant|authorization|cookie|api_?key|e-?mail|^code$|link|body/i;
const SECRET_TEXT = [
  [/[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, '[token]'],
  [/\b(gsk_|xkeysib-|AIza)[A-Za-z0-9_-]+/g, '[key]'],
  [/Bearer\s+\S+/gi, 'Bearer [token]'],
  [/[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g, '[e-mail]'],
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[secret]'],
  [/\b\d{6}\b/g, '[code]'],
];

function redact(value, field = '') {
  if (SECRET_FIELD.test(field)) return '[hidden]';
  if (typeof value === 'string') return SECRET_TEXT.reduce((text, [re, to]) => text.replace(re, to), value).slice(0, 400);
  if (Array.isArray(value)) return value.map((v) => redact(v));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  return value;
}

function write(level, event, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...redact(fields) });
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
}

module.exports = {
  redact,
  info: (event, fields) => write('info', event, fields),
  warn: (event, fields) => write('warn', event, fields),
  error: (event, fields) => write('error', event, fields),
  requestMiddleware: (req, res, next) => {
    const start = Date.now();
    const { path } = req; // routers shorten req.path later
    req.reqId = crypto.randomBytes(6).toString('hex');
    res.setHeader('X-Request-Id', req.reqId);
    res.on('finish', () => write('info', 'http_request', {
      reqId: req.reqId, method: req.method, path, status: res.statusCode, durationMs: Date.now() - start, uid: req.uid || null,
    }));
    next();
  },
};
