// Practice with an AI partner: conversation on the left, information on the right.
import React from 'react';
import { supportLink } from '../services/aiNotes';
import { speakWord } from '../services/speech';
import { Bubble, Composer, MessageList, MsgAction, Typing } from './chat';
import { Avatar, Button, Icon, Link, Words, cx, useText } from './ui';

export function TrialNote({ remaining, limit, compact }) {
  const { L } = useText();
  const none = remaining <= 0;
  return (
    <div className={cx('note', none ? 'bad' : remaining === 1 && 'warn', !compact && 'below')}>
      <Icon name={none ? 'alert-circle-outline' : 'chatbubbles-outline'} />
      <span className="grow">{none ? L('Ücretsiz mesaj hakkın doldu.', 'You have used your free turns.') : L(`Ücretsiz ${remaining}/${limit} mesaj hakkın kaldı.`, `${remaining} of ${limit} free turns left.`)}{!compact && <span className="muted"> {L('Pro ile veya kendi ücretsiz API anahtarınla devam edebilirsin.', 'Go on with Pro or with your own free API key.')}</span>}</span>
      <Link to="Pro" className="text-link">{L('Seçenekler', 'Options')}</Link>
    </div>
  );
}

function Support({ text }) {
  const { L } = useText();
  const link = supportLink(L('tr', 'en'));
  return <div className="note support" role="alert"><Icon name="heart-outline" /><span>{text} {link.before} <a className="text-link" href={link.url} target="_blank" rel="noreferrer">{link.label}</a></span></div>;
}

/** failed: { text, label, onRetry }; support: text for someone in a crisis; quiet: { text, label, onPress }. */
export const TalkNotes = ({ failed, support, quiet }) => (
  <>
    {support && <Support text={support} />}
    {quiet && <div className="note" role="status"><span className="grow">{quiet.text}</span><Button onClick={quiet.onPress}>{quiet.label}</Button></div>}
    {failed && <div className="note bad" role="alert"><Icon name="alert-circle-outline" /><span className="grow">{failed.text}</span><Button icon="refresh" onClick={failed.onRetry}>{failed.label}</Button></div>}
  </>
);

export const Recording = ({ seconds, onCancel, onSend }) => {
  const { t, L } = useText();
  return <div className="composer recording" role="status"><i className="rec" /><span className="grow">{L('Dinliyorum', 'Listening')} <b className="num">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</b></span><Button onClick={onCancel}>{t('cancelBtn')}</Button><Button kind="primary" icon="send" data-autofocus onClick={onSend}>{L('Bitir ve gönder', 'Finish and send')}</Button></div>;
};

/**
 * messages: [{ key, mine, text, at?, translation, translating, open, error, mistakes }]
 */
export default function Talk({ back, avatar, icon, title, status, actions, messages, thinking, onWord, onTranslate, isPro, lang = 'auto', older, note, composer, instead, serious, children }) {
  const { t, L } = useText();
  return (
    <div className={cx('talk', serious && 'quiet')}>
      <section className="card chat">
        <header className="chat-head">
          <Link {...back} className="btn btn-ghost btn-icon" aria-label={L('Geri', 'Back')} title={L('Geri', 'Back')}><Icon name="arrow-back" size={19} /></Link>
          <div className="row grow">{avatar ? <Avatar src={avatar} size={42} /> : <span className="tile"><Icon name={icon} size={20} /></span>}<div className="grow"><h1>{title}</h1><small>{status}</small></div></div>
          {actions}
        </header>
        <MessageList label={title} first={messages[0]?.key} last={`${messages.at(-1)?.key}${thinking ? 't' : ''}`} lastMine={messages.at(-1)?.mine} {...older}>
          {messages.map((m) => (
            <Bubble
              key={m.key} mine={m.mine} avatar={avatar} time={m.time}
              actions={!m.mine && <>
                {(isPro || !serious) && <MsgAction busy={m.translating} onClick={() => onTranslate(m)}>{m.open ? t('hideTranslateBtn') : t('translateBtn')}{!isPro && <span className="tag warn pro-tag">Pro</span>}</MsgAction>}
                <MsgAction onClick={() => speakWord(m.text, lang)}>{L('Dinle', 'Listen')}</MsgAction>
              </>}
            >
              <Words text={m.text} onWord={onWord} />
              {m.open && !m.translating && <p className="extra">{m.translation ? String(m.translation).replace(/\*\*/g, '') : m.error || t('translateFailedText')}</p>}
              {m.mistakes?.map((x, i) => (x.corrected || x.explanation) && <div key={i} className="extra fix">{x.corrected && <p><b>{L('Daha doğal', 'More natural')}:</b> {x.corrected}</p>}{x.explanation && <p className="small">{x.explanation}</p>}</div>)}
            </Bubble>
          ))}
          {thinking && <Typing avatar={avatar} label={t('mentorTypingText')} />}
        </MessageList>
        {note}
        {instead || <Composer {...composer} />}
      </section>
      <aside className="talk-side">{children}</aside>
    </div>
  );
}
