// Firebase access for the scripts: needs only the two Firebase settings.
const fs = require('node:fs');
const path = require('node:path');
const { parseServiceAccount } = require('../src/config');
const { connectFirebase } = require('../src/firebase');

module.exports = function connect() {
  const envFile = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId || !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    console.error('FIREBASE_PROJECT_ID and FIREBASE_SERVICE_ACCOUNT_JSON are needed (see .env.example).');
    process.exit(1);
  }
  const serviceAccount = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (serviceAccount.project_id !== projectId) {
    console.error('The service account belongs to a different project than FIREBASE_PROJECT_ID.');
    process.exit(1);
  }
  console.log(`Project: ${projectId}\n`);
  return connectFirebase({ serviceAccount, projectId });
};
