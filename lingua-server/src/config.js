const { paddleConfig } = require('./paddle');

// Reads and checks the settings. Nothing falls back to another project's values.
const REQUIRED = [
  'FIREBASE_PROJECT_ID', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_WEB_API_KEY', 'WEB_APP_URL',
  'HASH_SECRET', 'BREVO_API_KEY', 'BREVO_SENDER_EMAIL', 'GROQ_API_KEYS',
];
const LOCAL_ORIGIN = 'http://localhost:8090';

function parseServiceAccount(raw) {
  let text = String(raw || '').trim();
  if (!text.startsWith('{')) text = Buffer.from(text, 'base64').toString('utf8').trim();
  const account = JSON.parse(text);
  if (typeof account.private_key === 'string') account.private_key = account.private_key.replace(/\\n/g, '\n');
  return account;
}

function parseSender(raw) {
  const match = String(raw).trim().match(/^([^<]*)<([^>]+)>$/);
  return match ? { name: match[1].trim() || 'Lingua', email: match[2].trim() } : { name: 'Lingua', email: String(raw).trim() };
}

function loadConfig(env = process.env) {
  const value = (name) => String(env[name] || '').trim();
  const problems = REQUIRED.filter((name) => !value(name)).map((name) => `${name} is missing`);
  let serviceAccount = null;
  let webAppUrl = null;

  if (value('FIREBASE_SERVICE_ACCOUNT_JSON')) {
    try { serviceAccount = parseServiceAccount(value('FIREBASE_SERVICE_ACCOUNT_JSON')); } catch {
      problems.push('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON');
    }
    if (serviceAccount && value('FIREBASE_PROJECT_ID') && serviceAccount.project_id !== value('FIREBASE_PROJECT_ID')) {
      problems.push('FIREBASE_SERVICE_ACCOUNT_JSON belongs to a different project than FIREBASE_PROJECT_ID');
    }
  }
  if (value('WEB_APP_URL')) {
    try {
      webAppUrl = new URL(value('WEB_APP_URL'));
      const local = webAppUrl.hostname === 'localhost';
      if (webAppUrl.protocol !== 'https:' && !local) problems.push('WEB_APP_URL must start with https://');
      webAppUrl.search = '';
      webAppUrl.hash = '';
      if (!webAppUrl.pathname.endsWith('/')) webAppUrl.pathname += '/';
    } catch { problems.push('WEB_APP_URL is not a valid address'); }
  }
  if (value('HASH_SECRET') && value('HASH_SECRET').length < 32) problems.push('HASH_SECRET must have at least 32 characters');
  const sender = parseSender(value('BREVO_SENDER_EMAIL'));
  if (value('BREVO_SENDER_EMAIL') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email)) problems.push('BREVO_SENDER_EMAIL is not an e-mail address');
  if (problems.length) throw new Error(`Invalid settings:\n- ${problems.join('\n- ')}`);

  return {
    projectId: value('FIREBASE_PROJECT_ID'),
    serviceAccount,
    firebaseWebApiKey: value('FIREBASE_WEB_API_KEY'),
    webAppUrl: webAppUrl.href,
    allowedOrigins: [webAppUrl.origin, LOCAL_ORIGIN],
    hashSecret: value('HASH_SECRET'),
    brevoApiKey: value('BREVO_API_KEY'),
    mailSender: sender,
    mailDailyLimit: Number(value('MAIL_DAILY_LIMIT')) || 250,
    groqKeys: [...new Set(value('GROQ_API_KEYS').split(/[\s,;]+/).filter(Boolean))],
    geminiKey: value('GEMINI_API_KEY'),
    publicUrl: (value('PUBLIC_SERVER_URL') || value('RENDER_EXTERNAL_URL')).replace(/\/+$/, ''),
    ...paddleConfig(value), // null while Paddle is not set up; the server runs without it
    port: Number(value('PORT')) || 5001,
  };
}

module.exports = { REQUIRED, loadConfig, parseServiceAccount };
