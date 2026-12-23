// src/utils/avatar.js - Merkezi Avatar & Karikatür Çizim Servisi

// Sevimli Karikatür Çizim Presetleri (DiceBear Adventurer & Lorelei stilleri)
export const CARTOON_AVATARS = [
  'https://api.dicebear.com/7.x/adventurer/png?seed=Felix&backgroundColor=b6e3f4,c0aede,ffd5dc',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Aneka&backgroundColor=ffd5dc,ffdfbf,d1d4f9',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Milo&backgroundColor=c0aede,b6e3f4,ffd5dc',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Bella&backgroundColor=ffdfbf,ffd5dc,c0aede',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Leo&backgroundColor=d1d4f9,b6e3f4,ffd5dc',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Zoe&backgroundColor=ffd5dc,c0aede,b6e3f4',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Jasper&backgroundColor=b6e3f4,ffd5dc,c0aede',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Luna&backgroundColor=c0aede,ffdfbf,d1d4f9',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Max&backgroundColor=ffd5dc,b6e3f4,c0aede',
  'https://api.dicebear.com/7.x/adventurer/png?seed=Oliver&backgroundColor=b6e3f4,c0aede,d1d4f9',
  'https://api.dicebear.com/7.x/lorelei/png?seed=Lily&backgroundColor=b6e3f4,c0aede',
  'https://api.dicebear.com/7.x/lorelei/png?seed=Sam&backgroundColor=ffd5dc,ffdfbf',
];

export const AVATAR_MEMORY_CACHE = {};

export function setCachedUserAvatar(username, uri) {
  if (!username || !uri) return;
  AVATAR_MEMORY_CACHE[username.trim().toLowerCase()] = uri;
}

/**
 * Kullanıcının profil resmini döner.
 * Eğer özel yüklenmiş bir resim varsa onu, yoksa kullanıcı adına göre deterministik
 * bir karikatür çizimini döndürür. Böylece tüm sayfalarda AYNI resim görünür.
 */
export function getUserAvatar(userOrUsername) {
  if (!userOrUsername) {
    return CARTOON_AVATARS[0];
  }

  // Eğer nesne verilmişse ve profilePic doluysa
  if (typeof userOrUsername === 'object') {
    if (userOrUsername.profilePic && typeof userOrUsername.profilePic === 'string' && userOrUsername.profilePic.trim()) {
      if (userOrUsername.username) {
        AVATAR_MEMORY_CACHE[userOrUsername.username.trim().toLowerCase()] = userOrUsername.profilePic;
      }
      return userOrUsername.profilePic;
    }
  }

  const username = typeof userOrUsername === 'string'
    ? userOrUsername
    : (userOrUsername.username || 'user');

  const key = username.trim().toLowerCase();
  if (AVATAR_MEMORY_CACHE[key]) {
    return AVATAR_MEMORY_CACHE[key];
  }

  // Deterministik karikatür çizim URL'si:
  // Her kullanıcı için benzersiz, sevimli bir çizim üretir ve asla değişmez
  const cleanName = encodeURIComponent(key);
  return `https://api.dicebear.com/7.x/adventurer/png?seed=${cleanName}&backgroundColor=b6e3f4,c0aede,ffd5dc,ffdfbf,d1d4f9`;
}

export default getUserAvatar;

