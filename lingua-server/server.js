// Entry point of the Lingua web server. Settings: see .env.example.
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('./src/app');
const { loadConfig } = require('./src/config');
const { connectFirebase } = require('./src/firebase');
const logger = require('./src/logger');

const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message); // names of settings only, never their values
  process.exit(1);
}
if (!config.paddle) logger.info('paddle_off', { missingOrNotSandbox: config.paddleMissing.join(' ') });
createApp({ config, ...connectFirebase(config) }).listen(config.port, '0.0.0.0', () => logger.info('server_started', { port: config.port, project: config.projectId }));
