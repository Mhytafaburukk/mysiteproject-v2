// Writes the verification e-mail with a sample code to preview/mail.html. Sends nothing.
const fs = require('node:fs');
const path = require('node:path');
const { renderVerificationMail } = require('../src/mailTemplate');

const picture = fs.readFileSync(path.join(__dirname, '..', 'assets', 'mascot_hero.png')).toString('base64');
const { subject, html } = renderVerificationMail({
  isTr: true, otpCode: '482913', verifyLink: 'https://example.com/app/#/verify?p=signup&id=ornek&t=ornek', mascotMailUrl: `data:image/png;base64,${picture}`,
});
const file = path.join(__dirname, '..', 'preview', 'mail.html');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, html);
console.log(`${subject}\n${file}`);
