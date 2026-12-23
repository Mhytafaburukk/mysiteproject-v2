// Logic of the two maintenance scripts, separate from them so it can be tested.
const { nameKey } = require('./http');

async function allUsers(adminAuth) {
  const users = [];
  let page;
  do {
    page = await adminAuth.listUsers(1000, page?.pageToken);
    users.push(...page.users);
  } while (page.pageToken);
  return users;
}

/** Accounts whose e-mail was never verified. Reads only. */
async function listUnverified({ adminAuth, db }) {
  const names = new Map((await db.collection('users').select('firebaseUid').get()).docs.map((d) => [d.data().firebaseUid, d.id]));
  return (await allUsers(adminAuth))
    .filter((u) => !u.emailVerified)
    .map((u) => ({ email: u.email || '(anonymous)', username: names.get(u.uid) || '(no profile)', created: u.metadata?.creationTime || '', lastSignIn: u.metadata?.lastSignInTime || '', uid: u.uid }));
}

const OLD_EMAIL_FIELDS = ['email', 'emailVerified', 'pendingEmail', 'previousEmail', 'firebaseAuthEmail', 'pendingEmailRequestedAt'];

/** Moves e-mails out of the readable profiles and reserves existing usernames. Without apply: only reports. */
async function migrateEmails({ adminAuth, db, apply = false }) {
  const { FieldValue } = require('firebase-admin/firestore');
  const accounts = new Map((await allUsers(adminAuth)).map((u) => [u.uid, u]));
  const report = { profiles: 0, moved: [], reserved: [], conflicts: [], noAccount: [], withPassword: [] };
  for (const doc of (await db.collection('users').get()).docs) {
    const d = doc.data();
    const username = doc.id;
    const uid = d.firebaseUid;
    report.profiles += 1;
    if (d.password) report.withPassword.push(username);
    if (!uid || !accounts.has(uid)) { report.noAccount.push(username); continue; }

    const old = [...OLD_EMAIL_FIELDS, 'inboxNotifications'].filter((f) => f in d);
    const nameRef = db.collection('usernames').doc(nameKey(username));
    const taken = (await nameRef.get()).data();
    if (taken && taken.uid !== uid) report.conflicts.push(`${username} = ${taken.username}`);
    else if (!taken) {
      report.reserved.push(username);
      if (apply) await nameRef.create({ uid, username, state: 'active' });
    }
    const privateRef = db.collection('users_private').doc(uid);
    if (old.length || !(await privateRef.get()).exists) {
      report.moved.push(username);
      if (apply) {
        const batch = db.batch();
        batch.set(privateRef, { uid, username, email: accounts.get(uid).email || '', ...(d.inboxNotifications ? { inboxNotifications: d.inboxNotifications } : {}) }, { merge: true });
        if (old.length) batch.update(doc.ref, Object.fromEntries(old.map((f) => [f, FieldValue.delete()])));
        await batch.commit();
      }
    }
  }
  return report;
}

module.exports = { listUnverified, migrateEmails };
