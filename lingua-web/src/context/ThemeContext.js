// src/context/ThemeContext.js - Global Color Theme + Semantic WCAG AA Token System (Light & Dark)
import React, { createContext, useContext, useEffect, useState } from 'react';
import Storage from '../services/storage';
import { LIGHT_TINT_RATIOS, LIGHT_BASE, DARK_BASE } from '../theme/tintConfig';

const THEME_MODE_KEY = '@lingua_theme_mode_v1';

// ── WCAG AA Color & Contrast Utilities (pure JS) ─────────────────────────────
export const hexToRgb = (hex) => {
  if (!hex || typeof hex !== 'string') return { r: 0, g: 0, b: 0 };
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
};

const rgbToHex = ({ r, g, b }) =>
  '#' +
  [r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('');

export const mixHex = (fgHex, bgHex = '#ffffff', ratio = 0.08) => {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  const t = Math.max(0, Math.min(1, Number(ratio) || 0));
  return rgbToHex({
    r: bg.r * (1 - t) + fg.r * t,
    g: bg.g * (1 - t) + fg.g * t,
    b: bg.b * (1 - t) + fg.b * t,
  });
};

export const withAlpha = (hex, alpha) => {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const relativeLuminance = (hex) => {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

export const contrastRatio = (fgHex, bgHex) => {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
};

export const pickOnColor = (bgHex, lightCandidate = '#ffffff', darkCandidate = '#0f172a') => {
  const cLight = contrastRatio(lightCandidate, bgHex);
  const cDark = contrastRatio(darkCandidate, bgHex);
  return cLight >= cDark ? lightCandidate : darkCandidate;
};

export const ensureContrast = (fgHex, bgHex, minRatio = 4.5) => {
  if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex;
  const bgIsLight = relativeLuminance(bgHex) > 0.45;
  let { r, g, b } = hexToRgb(fgHex);
  for (let i = 0; i < 40; i++) {
    if (bgIsLight) {
      r *= 0.9;
      g *= 0.9;
      b *= 0.9;
    } else {
      r = r + (255 - r) * 0.12;
      g = g + (255 - g) * 0.12;
      b = b + (255 - b) * 0.12;
    }
    const next = rgbToHex({ r, g, b });
    if (contrastRatio(next, bgHex) >= minRatio) return next;
  }
  return bgIsLight ? '#0f172a' : '#f8fafc';
};

export const BRAND_TOKENS = {
  proGradient: ['#f97316', '#ec4899', '#6366f1'],
  proText: '#ffffff',
  proGold: '#fbbf24',
};

export const THEME_PRESETS = [
  // ── 3 ESSENTIAL FREE COLOR THEMES ──
  {
    id: 'cobalt',
    name: 'Midnight Cobalt',
    isPro: false,
    animated: false,
    bg: ['#172a5c', '#0b132b', '#050811'],
    header: ['#14224a', '#090f22'],
    accent: '#38bdf8',
    lightAccent: '#0369a1',
    accentText: '#050811',
    accentSoft: 'rgba(56, 189, 248, 0.14)',
    card: 'rgba(18, 28, 52, 0.84)',
    border: 'rgba(96, 165, 250, 0.24)',
    lightBorder: 'rgba(3, 105, 161, 0.22)',
  },
  {
    id: 'emerald',
    name: 'Emerald Pine',
    isPro: false,
    animated: false,
    bg: ['#0b382c', '#071d18', '#04090c'],
    header: ['#0d3b2e', '#071a16'],
    accent: '#34d399',
    lightAccent: '#047857',
    accentText: '#050811',
    accentSoft: 'rgba(52, 211, 153, 0.14)',
    card: 'rgba(10, 34, 29, 0.84)',
    border: 'rgba(52, 211, 153, 0.24)',
    lightBorder: 'rgba(4, 120, 87, 0.22)',
  },
  {
    id: 'royal_violet',
    name: 'Royal Violet',
    isPro: false,
    animated: true,
    orbColors: ['#a855f7', '#ec4899', '#6366f1'],
    bg: ['#3b0764', '#1e063b', '#070212'],
    header: ['#4c1d95', '#240747'],
    accent: '#c084fc',
    lightAccent: '#7e22ce',
    accentText: '#050811',
    accentSoft: 'rgba(192, 132, 252, 0.16)',
    card: 'rgba(38, 13, 68, 0.86)',
    border: 'rgba(192, 132, 252, 0.34)',
    lightBorder: 'rgba(126, 34, 206, 0.24)',
  },

  // ── 3 EXCLUSIVE NEON ANIMATED PRO THEMES ──
  {
    id: 'aurora',
    name: 'Aurora Prism',
    isPro: true,
    animated: true,
    orbColors: ['#a855f7', '#38bdf8', '#34d399'],
    bg: ['#1b124d', '#0b1e47', '#04091b'],
    header: ['#2d1666', '#0e284d'],
    accent: '#34d399',
    lightAccent: '#6d28d9',
    accentText: '#050811',
    accentSoft: 'rgba(124, 58, 237, 0.14)',
    card: 'rgba(20, 22, 62, 0.84)',
    border: 'rgba(129, 140, 248, 0.34)',
    lightBorder: 'rgba(109, 40, 217, 0.24)',
  },
  {
    id: 'velvet',
    name: 'Velvet Neon',
    isPro: true,
    animated: true,
    orbColors: ['#f43f5e', '#c084fc', '#fb923c'],
    bg: ['#3b0a2a', '#1d0826', '#08030e'],
    header: ['#4a0e35', '#240a2e'],
    accent: '#fb7185',
    lightAccent: '#be123c',
    accentText: '#050811',
    accentSoft: 'rgba(244, 63, 94, 0.14)',
    card: 'rgba(42, 12, 36, 0.86)',
    border: 'rgba(251, 113, 133, 0.34)',
    lightBorder: 'rgba(190, 18, 60, 0.24)',
  },
  {
    id: 'cyber',
    name: 'Cyber Supernova',
    isPro: true,
    animated: true,
    orbColors: ['#22d3ee', '#3b82f6', '#a855f7'],
    bg: ['#062c43', '#05192d', '#020710'],
    header: ['#083854', '#051e34'],
    accent: '#22d3ee',
    lightAccent: '#0e7490',
    accentText: '#050811',
    accentSoft: 'rgba(34, 211, 238, 0.14)',
    card: 'rgba(8, 33, 52, 0.85)',
    border: 'rgba(34, 211, 238, 0.34)',
    lightBorder: 'rgba(14, 116, 144, 0.24)',
  },
];

export const buildThemeTokens = (preset, mode = 'dark') => {
  const base = preset || THEME_PRESETS[0];
  const isLight = mode === 'light';

  if (isLight) {
    const background = LIGHT_BASE.background;
    const inputBg = LIGHT_BASE.inputBg;
    const modalSurface = LIGHT_BASE.modalSurface;
    const rawAccent = base.lightAccent || base.accent;
    const tintSource = rawAccent;

    const surfaceTint1 = mixHex(tintSource, '#ffffff', LIGHT_TINT_RATIOS.surfaceTint1);
    const surfaceTint2 = mixHex(tintSource, '#ffffff', LIGHT_TINT_RATIOS.surfaceTint2);
    const surfaceTint3 = mixHex(tintSource, '#ffffff', LIGHT_TINT_RATIOS.surfaceTint3);
    const borderTint = mixHex(tintSource, '#ffffff', LIGHT_TINT_RATIOS.borderTint);
    const borderStrong = mixHex(tintSource, '#ffffff', Math.min(0.42, LIGHT_TINT_RATIOS.borderTint + 0.14));

    const accent = ensureContrast(rawAccent, surfaceTint1, 4.5);
    const accentStrong = ensureContrast(rawAccent, surfaceTint3, 4.8);
    const onAccent = pickOnColor(accent, '#ffffff', LIGHT_BASE.textPrimary);
    const accentSoft = surfaceTint2;

    const success = '#047857';
    const warning = '#b45309';
    const danger = '#be123c';
    const info = '#0369a1';

    return {
      ...base,
      isLight: true,
      themeMode: 'light',
      // Centralized Semantic Surfaces
      background,
      surfaceTint1,
      surfaceTint2,
      surfaceTint3,
      borderTint,
      inputBg,
      modalSurface,
      surfaceDisabled: LIGHT_BASE.surfaceDisabled,
      // Mapped Surface Aliases (so all existing theme.card/surface references automatically tint!)
      surface: surfaceTint1,
      surfaceSolid: surfaceTint1,
      surfaceVariant: surfaceTint2,
      surfaceVariantSolid: surfaceTint2,
      // Semantic Text
      textPrimary: LIGHT_BASE.textPrimary,
      textSecondary: LIGHT_BASE.textSecondary,
      textMuted: LIGHT_BASE.textMuted,
      textDisabled: LIGHT_BASE.textDisabled,
      // Semantic Borders
      border: borderTint,
      borderStrong,
      // Dynamic Accent
      accent,
      onAccent,
      accentSoft,
      accentStrong,
      onAccentSoft: accentStrong,
      // Semantic Status + onX + Soft + Strong
      success,
      onSuccess: '#ffffff',
      successSoft: mixHex(success, '#ffffff', 0.11),
      successStrong: '#065f46',
      warning,
      onWarning: '#ffffff',
      warningSoft: mixHex(warning, '#ffffff', 0.11),
      warningStrong: '#92400e',
      danger,
      onDanger: '#ffffff',
      dangerSoft: mixHex(danger, '#ffffff', 0.10),
      dangerStrong: '#9f1239',
      info,
      onInfo: '#ffffff',
      infoSoft: mixHex(info, '#ffffff', 0.11),
      infoStrong: '#075985',
      // Brand Exceptions
      brand: BRAND_TOKENS,
      // Legacy Aliases
      bg: [background, background, background],
      header: [background, background],
      card: surfaceTint1,
      accentText: onAccent,
      text: LIGHT_BASE.textPrimary,
      subText: LIGHT_BASE.textSecondary,
    };
  }

  // Dark Mode (appearance preserved; unified token contract exposed)
  const surfaceSolid = base.bg[1] || '#0b132b';
  const surfaceVariantSolid = '#1e293b';
  const accent = ensureContrast(base.accent, surfaceSolid, 4.5);
  const accentStrong = ensureContrast(base.accent, surfaceVariantSolid, 4.8);
  const onAccent = pickOnColor(accent, '#ffffff', '#050811');
  const accentSoft = withAlpha(accent, 0.16);
  const surfaceTint1 = base.card;
  const surfaceTint2 = `rgba(255, 255, 255, ${DARK_BASE.surfaceTint2Alpha})`;
  const surfaceTint3 = `rgba(255, 255, 255, ${DARK_BASE.surfaceTint3Alpha})`;

  const success = '#34d399';
  const warning = '#fbbf24';
  const danger = '#fb7185';
  const info = '#38bdf8';

  return {
    ...base,
    isLight: false,
    themeMode: 'dark',
    // Semantic Surfaces
    background: base.bg[2] || '#050811',
    surfaceTint1,
    surfaceTint2,
    surfaceTint3,
    borderTint: base.border,
    inputBg: surfaceVariantSolid,
    modalSurface: surfaceSolid,
    surfaceDisabled: DARK_BASE.surfaceDisabled,
    surface: surfaceTint1,
    surfaceSolid,
    surfaceVariant: surfaceTint2,
    surfaceVariantSolid,
    // Semantic Text
    textPrimary: DARK_BASE.textPrimary,
    textSecondary: DARK_BASE.textSecondary,
    textMuted: DARK_BASE.textMuted,
    textDisabled: DARK_BASE.textDisabled,
    // Semantic Borders
    border: base.border,
    borderStrong: 'rgba(255, 255, 255, 0.22)',
    // Dynamic Accent
    accent,
    onAccent,
    accentSoft,
    accentStrong,
    onAccentSoft: accentStrong,
    // Semantic Status + onX + Soft + Strong
    success,
    onSuccess: '#050811',
    successSoft: 'rgba(52, 211, 153, 0.16)',
    successStrong: '#6ee7b7',
    warning,
    onWarning: '#050811',
    warningSoft: 'rgba(251, 191, 36, 0.16)',
    warningStrong: '#fde68a',
    danger,
    onDanger: '#050811',
    dangerSoft: 'rgba(251, 113, 133, 0.16)',
    dangerStrong: '#fda4af',
    info,
    onInfo: '#050811',
    infoSoft: 'rgba(56, 189, 248, 0.16)',
    infoStrong: '#7dd3fc',
    // Brand Exceptions
    brand: BRAND_TOKENS,
    // Legacy Aliases
    accentText: onAccent,
    text: DARK_BASE.textPrimary,
    subText: DARK_BASE.textSecondary,
  };
};

const PRESET_MAP = THEME_PRESETS.reduce((acc, p) => {
  acc[p.id] = p;
  return acc;
}, {});

export const isThemePro = (presetId) => Boolean(PRESET_MAP[presetId]?.isPro);

export const DEFAULT_PAGE_THEMES = {
  Dashboard: 'cobalt',
  WordList: 'cobalt',
  WordQuiz: 'cobalt',
  WordMatch: 'cobalt',
  Sohbetler: 'cobalt',
  DirectMessage: 'cobalt',
  VideoCall: 'cobalt',
  Progress: 'cobalt',
  Mentor: 'cobalt',
  Profile: 'cobalt',
};

export const THEME_PAGES = [{ key: 'ALL', label: 'All Screens' }];

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const [globalThemeId, setGlobalThemeId] = useState('cobalt');
  const [themeMode, setThemeModeState] = useState('dark'); // 'dark' | 'light'

  useEffect(() => {
    Storage.get(Storage.KEYS.PAGE_THEMES, null)
      .then((saved) => {
        const normalizeId = (val) => (val === 'sunset' ? 'royal_violet' : val);
        if (typeof saved === 'string' && PRESET_MAP[normalizeId(saved)]) {
          setGlobalThemeId(normalizeId(saved));
        } else if (saved && typeof saved === 'object') {
          const candidate = normalizeId(saved.ALL || saved.Profile || saved.Dashboard || Object.values(saved)[0]);
          if (candidate && PRESET_MAP[candidate]) {
            setGlobalThemeId(candidate);
          }
        }
      })
      .catch(() => {});

    Storage.get(THEME_MODE_KEY, 'dark')
      .then((mode) => {
        if (mode === 'light' || mode === 'dark') {
          setThemeModeState(mode);
        }
      })
      .catch(() => {});
  }, []);

  const persistGlobalTheme = async (presetId) => {
    const validId = PRESET_MAP[presetId] ? presetId : 'cobalt';
    setGlobalThemeId(validId);
    const nextMap = {};
    Object.keys(DEFAULT_PAGE_THEMES).forEach((k) => {
      nextMap[k] = validId;
    });
    nextMap.ALL = validId;
    try {
      await Storage.set(Storage.KEYS.PAGE_THEMES, nextMap);
    } catch (_) {}
  };

  const setThemeMode = async (mode) => {
    const next = mode === 'light' ? 'light' : 'dark';
    setThemeModeState(next);
    try {
      await Storage.set(THEME_MODE_KEY, next);
    } catch (_) {}
  };

  const toggleThemeMode = async () => {
    await setThemeMode(themeMode === 'light' ? 'dark' : 'light');
  };

  const getPageThemeId = () => (PRESET_MAP[globalThemeId] ? globalThemeId : 'cobalt');

  const getPageTheme = () => {
    const id = getPageThemeId();
    const base = PRESET_MAP[id] || THEME_PRESETS[0];
    return buildThemeTokens(base, themeMode);
  };

  const setPageTheme = async (_screenKey, presetId) => {
    await persistGlobalTheme(presetId);
  };

  const applyThemeToAll = async (presetId) => {
    await persistGlobalTheme(presetId);
  };

  const resetAllThemes = async () => {
    await persistGlobalTheme('cobalt');
  };

  return (
    <ThemeContext.Provider
      value={{
        pageThemes: { ALL: globalThemeId },
        themeMode,
        setThemeMode,
        toggleThemeMode,
        getPageTheme,
        getPageThemeId,
        setPageTheme,
        applyThemeToAll,
        resetAllThemes,
        THEME_PRESETS,
        THEME_PAGES,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
