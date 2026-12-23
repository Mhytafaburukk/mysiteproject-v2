// Who is calling? Every protected route needs a Firebase ID token.
const { ApiError, route } = require('./http');

function createAuth({ adminAuth }) {
  const requireSession = route(async (req, _res, next) => {
    const header = String(req.get('authorization') || '');
    if (!header.startsWith('Bearer ')) throw new ApiError(401, 'AUTH_TOKEN_REQUIRED', 'Oturum doğrulaması gerekli. Lütfen tekrar giriş yapın.');
    let token;
    try {
      token = await adminAuth.verifyIdToken(header.slice(7).trim());
    } catch {
      throw new ApiError(401, 'AUTH_TOKEN_EXPIRED', 'Oturum süreniz doldu veya geçersiz. Lütfen tekrar giriş yapın.');
    }
    if (token.firebase?.sign_in_provider === 'anonymous') throw new ApiError(401, 'ACCOUNT_REQUIRED', 'Bu özellik için giriş yapmalısınız.');
    req.uid = token.uid;
    req.emailVerified = token.email_verified === true;
    next();
  });

  // Firebase's public API lets anyone create an account with any address, so features need a verified one.
  const requireMember = [requireSession, (req, _res, next) => next(
    req.emailVerified ? undefined : new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Önce e-posta adresinizi doğrulayın.')
  )];

  return { requireSession, requireMember };
}

module.exports = { createAuth };
