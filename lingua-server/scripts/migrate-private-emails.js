// Moves e-mails from the readable profiles to users_private and reserves existing usernames.
//   npm run migrate:emails              shows what would change
//   npm run migrate:emails -- --apply   does it
const { migrateEmails } = require('../src/maintenance');

const apply = process.argv.includes('--apply');
migrateEmails({ ...require('./connect')(), apply }).then((r) => {
  const show = (label, list) => console.log(`${label}: ${list.length}${list.length ? `  (${list.join(', ')})` : ''}`);
  console.log(`Profiles: ${r.profiles}`);
  show(apply ? 'E-mail moved' : 'E-mail would move', r.moved);
  show(apply ? 'Username reserved' : 'Username would be reserved', r.reserved);
  show('Same name as another user (check by hand)', r.conflicts);
  show('Profile without a Firebase account (left as is)', r.noAccount);
  show('Profile that contains an old password field (left as is)', r.withPassword);
  if (!apply) console.log('\nNothing was changed. Run again with --apply to do it.');
}).catch((err) => { console.error(err.message); process.exit(1); });
