// Pieces shared by every desktop conversation: partner chats, the AI mentor and scenarios.
import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { Avatar, Button, cx, useText } from './ui';

/** Scrolls to new messages while the reader is at the end; keeps the place when older ones are added above. */
export function MessageList({ children, first, last, lastMine, onOlder, hasOlder, loadingOlder, label, footer }) {
  const box = useRef(null);
  const body = useRef(null);
  const state = useRef({ atEnd: true, height: 0, first: null, last: null });
  const settle = useCallback(() => {
    const el = box.current;
    const s = state.current;
    if (!el) return;
    if (s.last !== last && lastMine) s.atEnd = true;
    if (s.atEnd) el.scrollTop = el.scrollHeight;
    else if (s.first !== first && s.last === last) el.scrollTop += el.scrollHeight - s.height;
    Object.assign(s, { first, last, height: el.scrollHeight });
  }, [first, last, lastMine]);
  useLayoutEffect(settle);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => { if (state.current.atEnd) box.current.scrollTop = box.current.scrollHeight; state.current.height = box.current?.scrollHeight; });
    watch.observe(body.current);
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const { L } = useText();
  return (
    <div
      ref={box} className="messages" role="log" aria-label={label} tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget;
        state.current.atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        if (el.scrollTop < 60 && hasOlder && !loadingOlder && el.scrollHeight > el.clientHeight) onOlder?.();
      }}
    >
      <div ref={body} className="messages-in">
        {hasOlder && <Button kind="ghost" size="sm" className="older" busy={loadingOlder} onClick={onOlder}>{L('Eski mesajları göster', 'Show older messages')}</Button>}
        {children}
        {footer}
      </div>
    </div>
  );
}

export const Bubble = ({ mine, avatar, time, actions, children, wide }) => (
  <div className={cx('msg', mine && 'mine')}>
    {avatar && !mine && <Avatar src={avatar} size={32} />}
    <div className={cx('msg-body', wide && 'wide')}>
      <div className="bubble">{children}</div>
      <div className="msg-foot">{actions}{time && <time>{time}</time>}</div>
    </div>
  </div>
);
export const MsgAction = ({ children, busy, ...rest }) => <button type="button" className="msg-action" disabled={busy} {...rest}>{busy ? <span className="spinner" /> : null}{children}</button>;
export const Typing = ({ avatar, label }) => <div className="msg">{avatar && <Avatar src={avatar} size={32} />}<div className="bubble typing" role="status" aria-label={label}><i /><i /><i /></div></div>;

/** Grows with the text. Enter sends, Shift+Enter starts a new line. */
export function Composer({ value, onChange, onSend, placeholder, disabled, busy, before, after, onFile, hint }) {
  const { L } = useText();
  const field = useRef(null);
  const last = useRef(value);
  useLayoutEffect(() => {
    const el = field.current;
    if (value && value !== last.current && document.activeElement !== el) { el.focus(); el.setSelectionRange(value.length, value.length); } // filled by a suggestion
    last.current = value;
    el.style.height = 'auto';
    el.style.height = `${Math.min(168, el.scrollHeight + 2)}px`;
  }, [value]);
  const ready = value.trim() && !disabled && !busy;
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); if (ready) onSend(); }}>
      {before}
      <textarea
        ref={field} className="input" rows={1} value={value} placeholder={placeholder} aria-label={placeholder} title={hint || L('Enter gönderir, Shift+Enter yeni satır açar', 'Enter sends, Shift+Enter starts a new line')}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => { const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')); if (file && onFile) { e.preventDefault(); onFile(file); } }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (ready) onSend();
        }}
      />
      {after && !value.trim() ? after : <Button type="submit" kind="primary" icon="send" busy={busy} disabled={!ready} aria-label={L('Gönder', 'Send')} title={L('Gönder (Enter)', 'Send (Enter)')} />}
    </form>
  );
}

const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toDateString(); };
/** Date line between messages of different days. */
export function DayMark({ at, before }) {
  const { L, locale } = useText();
  if (!at || day(at) === day(before)) return null;
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400000);
  const text = day(at) === day(today) ? L('Bugün', 'Today') : day(at) === day(yesterday) ? L('Dün', 'Yesterday') : new Date(at).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  return <p className="day"><span>{text}</span></p>;
}
export const clock = (at) => new Date(at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
