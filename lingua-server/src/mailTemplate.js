// The ready-made Lingua verification e-mail. Design and texts are unchanged; only the name is
// optional, because at sign-up no username exists yet.
function renderVerificationMail({ isTr = true, username: rawName = '', otpCode, verifyLink, mascotMailUrl }) {
  const username = String(rawName || '').replace(/[<>&"]/g, '');
  const subject = isTr
    ? `Lingua • E-posta Doğrulama Kodun: ${otpCode}`
    : `Lingua • Your Verification Code: ${otpCode}`;
  const heading = isTr
    ? `Merhaba${username ? ` ${username}` : ''}, E-postanı Doğrula`
    : `Hello${username ? ` ${username}` : ''}, Confirm Your Email`;
  const intro = isTr
    ? 'Aşağıdaki 6 haneli kodu Lingua uygulamasına girebilir veya tek tıkla doğrulama butonunu kullanabilirsin.'
    : 'Enter the 6-digit code below in the Lingua app or tap the verification button.';
  const codeLabel = isTr ? '6 Haneli Doğrulama Kodun (15 dk geçerli)' : 'Your 6-Digit Verification Code (valid 15 min)';
  const btnLabel = isTr ? 'E-postamı Doğrula ✓' : 'Verify My Email ✓';
  const fallbackNote = isTr
    ? 'Buton açılmazsa bu güvenli Lingua bağlantısını tarayıcına yapıştırabilirsin:'
    : 'If the button does not open, copy and paste this secure Lingua link into your browser:';
  const footerNote = isTr
    ? 'Bu e-posta Lingua hesap güvenliğin için gönderildi. İşlemi sen yapmadıysan yok sayabilirsin.'
    : 'Sent securely by Lingua for account verification. If you did not request this, you can safely ignore it.';

  const html = `<!DOCTYPE html>
<html lang="${isTr ? 'tr' : 'en'}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#050811;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f8fafc;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#050811;padding:32px 14px;">
    <tr><td align="center">
  <table role="presentation" width="100%" style="max-width:520px;background-color:#0b1124;border:1px solid rgba(167,139,250,0.34);border-radius:24px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.55);">
    <tr><td style="padding:30px 28px 22px;background:linear-gradient(135deg,#1e1248 0%,#0f1c3f 55%,#071333 100%);text-align:center;border-bottom:1px solid rgba(167,139,250,0.22);">
      <div style="font-size:26px;font-weight:900;letter-spacing:-0.5px;color:#ffffff;">Lingua</div>
      <div style="margin:14px auto 12px;width:78px;height:78px;border-radius:50%;background:rgba(168,85,247,0.22);border:2px solid #a855f7;overflow:hidden;">
        <img src="${mascotMailUrl}" width="74" height="74" alt="Lingua" style="display:block;width:74px;height:74px;object-fit:contain;margin:2px auto 0;" />
      </div>
      <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.3;color:#ffffff;font-weight:900;">${heading}</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#7dd3fc;font-weight:700;letter-spacing:0.3px;">${isTr ? 'Güvenli Hesap Doğrulama' : 'Secure Email Confirmation'}</p>
    </td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#cbd5e1;text-align:center;">${intro}</p>
      <div style="background:rgba(56,189,248,0.1);border:1px solid rgba(56,189,248,0.35);border-radius:16px;padding:16px;text-align:center;margin:0 0 22px;">
        <div style="font-size:11px;font-weight:700;color:#7dd3fc;letter-spacing:0.4px;text-transform:uppercase;margin-bottom:6px;">${codeLabel}</div>
        <div style="font-size:32px;font-weight:900;letter-spacing:8px;color:#ffffff;">${otpCode}</div>
      </div>
      <div style="text-align:center;margin:18px 0 24px;">
        <a href="${verifyLink}" style="display:inline-block;padding:15px 34px;border-radius:14px;background:linear-gradient(90deg,#a855f7 0%,#38bdf8 55%,#34d399 100%);color:#041226;font-size:15px;font-weight:900;text-decoration:none;letter-spacing:0.2px;">${btnLabel}</a>
      </div>
      <div style="background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.18);border-radius:12px;padding:14px;">
        <p style="margin:0 0 6px;font-size:11.5px;color:#94a3b8;">${fallbackNote}</p>
        <p style="margin:0;font-size:11px;line-height:1.45;word-break:break-all;color:#7dd3fc;">${verifyLink}</p>
      </div>
      <p style="margin:20px 0 0;font-size:11.5px;line-height:1.5;color:#64748b;text-align:center;">${footerNote}</p>
    </td></tr>
  </table>
    </td></tr>
  </table>
</body>
</html>`;

  const textBody = `${heading}\n\n${codeLabel}: ${otpCode}\n\n${intro}\n\n${verifyLink}`;
  return { subject, html, text: textBody };
}

// Same shell for an address that already has an account: no code and no verification link.
function renderExistingAccountMail({ isTr = true, appUrl, mascotMailUrl }) {
  const marker = '000000';
  const mail = renderVerificationMail({ isTr, otpCode: marker, verifyLink: appUrl, mascotMailUrl });
  const title = isTr ? 'Zaten Bir Hesabın Var' : 'You Already Have an Account';
  const intro = isTr
    ? 'Bu e-posta adresiyle açılmış bir Lingua hesabı var. Yeni hesap açmak yerine giriş yapabilirsin.'
    : 'A Lingua account already exists for this email address. You can sign in instead of creating a new one.';
  const html = mail.html
    .replace(/(<h1[^>]*>)[^<]*(<\/h1>)/, `$1${title}$2`)
    .replace(/(<p style="margin:0 0 18px;[^>]*>)[^<]*(<\/p>)/, `$1${intro}$2`)
    .replace(/\s*<div style="background:rgba\(56,189,248,0\.1\)[\s\S]*?<\/div>\s*<div[^>]*>000000<\/div>\s*<\/div>/, '')
    .replace(/(font-weight:900;text-decoration:none;[^>]*>)[^<]*(<\/a>)/, `$1${isTr ? 'Giriş Yap' : 'Sign In'}$2`);
  return { subject: `Lingua • ${title}`, html, text: `${title}\n\n${intro}\n\n${appUrl}` };
}

module.exports = { renderVerificationMail, renderExistingAccountMail };
