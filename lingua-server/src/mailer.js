// Sends through Brevo only. Success means Brevo accepted the message.
const logger = require('./logger');
const { ApiError } = require('./http');
const { renderExistingAccountMail, renderVerificationMail } = require('./mailTemplate');

function createMailer({ config, fetchImpl }) {
  const mascotMailUrl = `${config.publicUrl}/assets/mascot/mascot_hero.png`;

  async function send(to, { subject, html, text }) {
    let status = 'NETWORK';
    try {
      const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': config.brevoApiKey },
        body: JSON.stringify({ sender: config.mailSender, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) return;
      status = res.status;
    } catch { /* reported below */ }
    logger.warn('mail_not_sent', { provider: 'brevo', status });
    throw new ApiError(502, 'MAIL_NOT_SENT', `Doğrulama e-postası gönderilemedi. Lütfen biraz sonra tekrar deneyin. (Hata kodu: BREVO_${status})`);
  }

  return {
    sendCode: (to, { isTr, username, code, link }) => send(to, renderVerificationMail({ isTr, username, otpCode: code, verifyLink: link, mascotMailUrl })),
    sendExistingAccount: (to, { isTr }) => send(to, renderExistingAccountMail({ isTr, appUrl: config.webAppUrl, mascotMailUrl })),
  };
}

module.exports = { createMailer };
