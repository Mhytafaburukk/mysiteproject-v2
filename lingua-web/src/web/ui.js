// Building blocks of the desktop site: plain HTML elements styled by site.css.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { toPath } from '../../web/lib/routes.mjs';

export const cx = (...names) => names.filter(Boolean).join(' ');

/** Short text in the interface language: Turkish, otherwise English (same rule as the app). */
export const useText = () => {
  const { effectiveUiLang, t } = useLanguage();
  const tr = effectiveUiLang === 'tr';
  return { t, tr, L: (turkish, english) => (tr ? turkish : english), locale: effectiveUiLang || 'en' };
};

export const Icon = ({ name, size = 18, color = 'currentColor' }) => (
  <span className="icon" aria-hidden="true" style={{ width: size, height: size }}><Ionicons name={name} size={size} color={color} /></span>
);

/** A real link: middle click and "open in new tab" work. */
export function Link({ to, params, children, onClick, ...rest }) {
  const { navigate } = useNav();
  return (
    <a
      href={toPath(to, params)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        onClick?.(e);
        navigate(to, params);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/** Every Pro label outside a button leads to the Pro page. */
export const ProTag = ({ icon }) => <Link to="Pro" className="tag warn" title="Lingua Pro">{icon && <Icon name={icon} size={11} />}Pro</Link>;

export const Button = ({ kind = 'secondary', size, icon, busy, children, className, disabled, ...rest }) => (
  <button type="button" className={cx('btn', `btn-${kind}`, size && `btn-${size}`, !children && 'btn-icon', className)} disabled={disabled || busy} {...rest}>
    {busy ? <span className="spinner" /> : icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
    {children && <span>{children}</span>}
  </button>
);

export const Avatar = ({ src, size = 40, online, alt = '' }) => (
  <span className="avatar" style={{ width: size, height: size }}>
    <img src={src} alt={alt} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
    {online && <i className="online" />}
  </span>
);

export const PageHead = ({ title, text, children, back }) => (
  <header className="page-head">
    <div>
      {back}
      <h1>{title}</h1>
      {text && <p>{text}</p>}
    </div>
    {children && <div className="page-actions">{children}</div>}
  </header>
);

export const Section = ({ title, text, action, children, className }) => (
  <section className={cx('section', className)}>
    {(title || action) && (
      <div className="section-head"><div>{title && <h2>{title}</h2>}{text && <p>{text}</p>}</div>{action}</div>
    )}
    {children}
  </section>
);

export const Empty = ({ icon = 'file-tray-outline', title, text, children }) => (
  <div className="empty"><span className="empty-icon"><Icon name={icon} size={28} /></span><h3>{title}</h3>{text && <p>{text}</p>}{children}</div>
);

export const Progress = ({ value, label }) => (
  <div className="bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
);

export const Tabs = ({ items, value, onChange, label }) => (
  <div className="tabs" role="tablist" aria-label={label}>
    {items.map((it) => (
      <button
        key={it.id} type="button" role="tab" aria-selected={value === it.id} tabIndex={value === it.id ? 0 : -1}
        className={value === it.id ? 'on' : ''} onClick={() => onChange(it.id)}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = (items.findIndex((x) => x.id === value) + step + items.length) % items.length;
          onChange(items[next].id);
          e.currentTarget.parentElement.children[next].focus();
        }}
      >
        {it.icon && <Icon name={it.icon} size={16} />}{it.label}{it.count != null && <small>{it.count}</small>}
      </button>
    ))}
  </div>
);

export const Switch = ({ checked, onChange, label, disabled }) => (
  <button type="button" role="switch" className="switch" aria-checked={Boolean(checked)} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}><i /></button>
);

/** Button with a drop-down panel. Closes on outside click, Escape and after choosing an item. */
export function Menu({ label, trigger, children, className, align = 'end', onOpen, panelRole = 'menu' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); }
      if (panelRole !== 'menu' || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const items = [...box.current.querySelectorAll('[role^=menuitem]')];
      const next = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      items[(next + items.length) % items.length]?.focus();
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key); };
  }, [open, panelRole]);
  return (
    <div className={cx('menu', className)} ref={box}>
      <button type="button" className="menu-trigger" aria-label={label} title={label} aria-haspopup={panelRole} aria-expanded={open} aria-controls={id} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>{trigger}</button>
      {open && (
        <div id={id} role={panelRole} aria-label={label} className={cx('menu-panel', align)} onClick={(e) => { if (e.target.closest('[role^=menuitem], [data-close]')) setOpen(false); }}>{children}</div>
      )}
    </div>
  );
}

export const MenuItem = ({ icon, children, danger, ...rest }) => (
  <button type="button" role="menuitem" className={cx('menu-item', danger && 'danger')} {...rest}>{icon && <Icon name={icon} size={17} />}<span>{children}</span></button>
);

/** Centred window: keeps the focus inside, closes with Escape or a click beside it. */
export function Dialog({ open: wanted, onClose, title, children, footer, width = 520, className }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const { t } = useLanguage();
  const open = wanted && !useNav().covered; // hidden while the Pro page lies over this one
  useLayoutEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    const first = box.current?.querySelector('[data-autofocus], .dialog-body input, .dialog-body textarea') || box.current;
    first?.focus();
    const key = (e) => {
      // Only the window on top reacts.
      if ([...document.querySelectorAll('[aria-modal=true]')].at(-1) !== box.current) return;
      if (e.key === 'Escape') { e.stopPropagation(); close.current?.(); }
      if (e.key !== 'Tab') return;
      const all = [...box.current.querySelectorAll('a[href], button:not(:disabled), input, textarea, select, [tabindex="0"]')];
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement === edge || !box.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? all.at(-1) : all[0])?.focus();
      }
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); before?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={box} className={cx('dialog', className)} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} style={{ maxWidth: width }}>
        <div className="dialog-head"><h2>{title}</h2>{onClose && <Button kind="ghost" icon="close" aria-label={t('closeBtn') || 'Close'} onClick={onClose} />}</div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/** Theme colours as CSS variables. */
export function useThemeVars() {
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);
  const vars = {
    bg0: theme.bg[0], bg1: theme.bg[1], bg2: theme.bg[2], nav: theme.isLight ? '#ffffff' : theme.header[1], card: theme.card,
    solid: theme.modalSurface, raised: theme.surfaceVariantSolid, border: theme.borderTint, 'border-strong': theme.borderStrong,
    text: theme.textPrimary, text2: theme.textSecondary, muted: theme.textMuted, accent: theme.accent, 'on-accent': theme.onAccent,
    'accent-strong': theme.accentStrong, soft: theme.accentSoft, t2: theme.surfaceTint2, t3: theme.surfaceTint3, input: theme.inputBg,
    ok: theme.successStrong, 'ok-soft': theme.successSoft, warn: theme.warningStrong, 'warn-soft': theme.warningSoft,
    c1: theme.isLight ? '#0284c7' : '#0ea5e9', c2: '#d97706', // chart series, checked for colour blindness and contrast
    bad: theme.dangerStrong, 'bad-soft': theme.dangerSoft,
  };
  const key = JSON.stringify(vars);
  useLayoutEffect(() => {
    Object.entries(vars).forEach(([name, value]) => document.documentElement.style.setProperty(`--${name}`, value));
    document.documentElement.style.colorScheme = theme.isLight ? 'light' : 'dark';
  }, [key]);
  return theme;
}

/** Keyboard shortcuts of a page; silent while typing, in a window or menu, or under the Pro page. */
export function useKeys(handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable], [role=dialog], [role=menu]')) return;
      if (document.querySelector('[aria-modal=true], .page-body[hidden]')) return;
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button:not([aria-disabled=true]), a')) return; // the focused control reacts itself
      const handler = ref.current[e.key] || ref.current[e.key.toLowerCase()];
      if (!handler) return;
      e.preventDefault();
      handler();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/**
 * Text whose words open the dictionary window. A phrase can be marked with the mouse (Pro, as in the app).
 * Understands the **bold** and *italic* used in AI answers.
 */
export function Words({ text, onWord, className }) {
  const { isPro } = useAuth();
  const raw = String(text || '');
  const plain = raw.replace(/\*+/g, '');
  const onMouseUp = () => {
    const phrase = String(window.getSelection?.() || '').trim();
    if (isPro && /\s/.test(phrase) && phrase.length < 120 && plain.includes(phrase)) onWord(phrase, plain);
  };
  const words = (part) => part.split(/([\p{L}\p{M}\d]+(?:['’-][\p{L}\p{M}\d]+)*)/u).map((token, i) => (i % 2 && token.length > 1
    ? <span key={i} className="w" onClick={() => { if (String(window.getSelection?.() || '').trim() === '') onWord(token, plain); }}>{token}</span>
    : token));
  return (
    <span className={cx('words-text', className)} onMouseUp={onMouseUp}>
      {raw.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/).map((part, i) => {
        if (i % 2 === 0) return <React.Fragment key={i}>{words(part)}</React.Fragment>;
        return part.startsWith('**') ? <b key={i}>{words(part.slice(2, -2))}</b> : <em key={i}>{words(part.slice(1, -1))}</em>;
      })}
    </span>
  );
}

/** Picture that disappears instead of showing a broken image. */
export const Photo = ({ src, ...rest }) => <img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.classList.add('broken'); }} {...rest} />;
