// Lists accounts whose e-mail was never verified. Changes nothing.   npm run list:unverified
const { listUnverified } = require('../src/maintenance');

listUnverified(require('./connect')()).then((rows) => {
  if (rows.length) console.table(rows);
  console.log(`${rows.length} unverified account(s). Nothing was changed.`);
}).catch((err) => { console.error(err.message); process.exit(1); });
