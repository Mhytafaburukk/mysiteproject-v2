// src/theme/tintConfig.js - Centralized Light & Dark Surface Tint Ratios
// Bu dosyadaki oranları değiştirerek tüm açık tema kart ve kenarlık tonlarını tek yerden ayarlayabilirsiniz.

export const LIGHT_TINT_RATIOS = {
  surfaceTint1: 0.08,  // Ana kart yüzeyi (accent ile %8 beyaz karışımı)
  surfaceTint2: 0.14,  // Kart içi kutular, chipler, seçili öğeler (%14)
  surfaceTint3: 0.22,  // Vurgulu alanlar, aktif sekmeler, pressed durumu (%22)
  borderTint: 0.24,    // Kart ve kutu kenarlıkları (%24)
};

export const LIGHT_BASE = {
  background: '#ffffff',
  inputBg: '#ffffff',
  modalSurface: '#ffffff',
  surfaceDisabled: '#f1f5f9',
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',
  textDisabled: '#94a3b8',
};

export const DARK_BASE = {
  surfaceTint2Alpha: 0.08,
  surfaceTint3Alpha: 0.16,
  surfaceDisabled: 'rgba(148, 163, 184, 0.10)',
  textPrimary: '#f8fafc',
  textSecondary: '#cbd5e1',
  textMuted: '#94a3b8',
  textDisabled: '#64748b',
};
