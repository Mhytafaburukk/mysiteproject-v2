const { cert, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

function connectFirebase({ serviceAccount, projectId }) {
  const app = initializeApp({ credential: cert(serviceAccount), projectId });
  return { adminAuth: getAuth(app), db: getFirestore(app) };
}

module.exports = { connectFirebase };
