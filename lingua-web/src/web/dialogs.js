// Windows shared by several desktop pages. The matching app components keep the logic and render these from 900px.
import React, { useId } from 'react';
import { speakWord } from '../services/speech';
import { Button, Dialog, Icon, cx, useText } from './ui';

export function AlertDialog({ title, message, icon, confirmText, cancelText, destructive, loading, onConfirm, onCancel, children, confirmDisabled }) {
  const { L } = useText();
  const close = loading ? undefined : onCancel || onConfirm;
  return (
    <Dialog
      open onClose={close} title={title} width={460}
      footer={<>{cancelText && <Button disabled={loading} onClick={onCancel}>{cancelText}</Button>}<Button data-autofocus={children ? undefined : true} kind={destructive ? 'danger' : 'primary'} busy={loading} disabled={confirmDisabled} onClick={onConfirm}>{confirmText === 'OK' ? L('Tamam', 'OK') : confirmText}</Button></>}
    >
      <div className="row top">{icon && <span className={cx('tile', destructive && 'bad')}><Icon name={icon} size={20} /></span>}<div className="grow stack tight">{message && <p className="muted pre">{message}</p>}{children}</div></div>
    </Dialog>
  );
}

const LangSelect = ({ label, value, languages, onPick }) => {
  const { t } = useText();
  return (
    <fieldset className="choices"><legend>{label}</legend>
      <div>{languages.map((l) => <button key={l.code} type="button" className={cx('option', value === l.code && 'on')} aria-pressed={value === l.code} onClick={() => onPick(l.code)}><b className="code">{l.flag}</b><span>{t(`langName_${l.code}`)}</span>{value === l.code && <Icon name="checkmark" />}</button>)}</div>
    </fieldset>
  );
};
export const LanguagePickers = ({ languages, learningLang, nativeLang, onLearning, onNative }) => {
  const { t } = useText();
  return <div className="stack"><LangSelect label={t('learningLangLabel')} {...{ languages, value: learningLang, onPick: onLearning }} /><LangSelect label={t('nativeLangLabel')} {...{ languages, value: nativeLang, onPick: onNative }} /></div>;
};
export function LanguagesDialog({ open, onClose, ...pickers }) {
  const { t, L } = useText();
  return (
    <Dialog open={open} onClose={onClose} title={t('langPreferenceTitle')} width={640} footer={<Button kind="primary" onClick={onClose}>{L('Bitti', 'Done')}</Button>}>
      <p className="gap-below">{L('Ana dilin sitenin dilini, öğrendiğin dil kelime listesini ve dil partnerlerini belirler.', 'Your native language sets the site language; the one you learn sets the word list and partners.')}</p>
      <LanguagePickers {...pickers} />
    </Dialog>
  );
}

export function LookupDialog({ open, onClose, word, result, loading, errorMsg, saveOnlyMode, saved, isPro, remainingSaves, limit, saving, onSave, onSpeak }) {
  const { t, L } = useText();
  const full = !saved && !isPro && remainingSaves <= 0;
  return (
    <Dialog
      open={open} onClose={onClose} title={word} width={500}
      footer={<>{!isPro && <span className="muted small grow">{L(`Bugün kalan kaydetme: ${remainingSaves}/${limit}`, `Saves left today: ${remainingSaves}/${limit}`)}</span>}<Button icon="volume-high-outline" onClick={onSpeak}>{L('Dinle', 'Listen')}</Button><Button data-autofocus kind={saved ? 'secondary' : 'primary'} busy={saving} icon={saved ? 'bookmark' : 'bookmark-outline'} onClick={onSave}>{full ? L('Hak doldu, Pro’ya bak', 'Limit reached, see Pro') : saved ? t('lookupSavedBtn') : t('lookupSaveBtn')}</Button></>}
    >
      {saveOnlyMode ? <div className="note"><Icon name="eye-off-outline" />{t('quizSaveOnlyNote')}</div>
        : loading ? <div className="row muted"><span className="spinner" />{t('lookupLoading')}</div>
          : result?.meaning ? (
            <div className="stack tight">
              {result.partOfSpeech && <span className="tag accent fit">{result.partOfSpeech}</span>}
              <p className="meaning">{result.meaning}</p>
              {result.note && <p className="muted">{result.note}</p>}
              {result.examples?.length > 0 && <ul className="examples">{result.examples.map((ex, i) => <li key={i}><p>{ex.en}</p>{ex.tr && <p className="muted small">{ex.tr}</p>}</li>)}</ul>}
            </div>
          ) : <p className="muted">{errorMsg || t('lookupNotFound')}</p>}
    </Dialog>
  );
}

export function HintDialog({ task, onClose, onUseHint }) {
  const { t, L } = useText();
  return (
    <Dialog open={Boolean(task)} onClose={onClose} title={t('taskHintTitle')} width={560}>
      <div className="stack"><p><b>{t('goalLabel')}:</b> {task?.description}</p><p className="muted small">{L('Bir cümle seç; doğrudan gönderilir.', 'Choose a sentence to send it.')}</p>
        <div className="stack tight">{(task?.hints || []).map((hint) => (
          <div key={hint} className="row"><button type="button" className="option grow" onClick={() => { onClose(); onUseHint(hint); }}><span>{hint}</span><Icon name="send-outline" /></button><Button kind="ghost" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} onClick={() => speakWord(hint, 'en')} /></div>
        ))}</div>
      </div>
    </Dialog>
  );
}

/** Own Groq key (free) or Pro, when the free practice turns are used up. */
export function AccessDialog({ open, keyOnly, exhausted, value, onChange, status, busy, onSave, onClose, onPro }) {
  const { t, L } = useText();
  return (
    <Dialog open={open} onClose={onClose} title={keyOnly ? L('API anahtarı', 'API key') : exhausted ? t('trialExhaustedBannerTitle') : t('choiceModalHeader')} width={keyOnly ? 480 : 760}>
      {!keyOnly && <p className="gap-below">{t('trialExhaustedBannerSub')}</p>}
      <div className={cx('grid access', !keyOnly && 'g2')}>
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
          <div><h3>{L('Kendi ücretsiz anahtarın', 'Your own free key')}</h3><p className="muted small">{L('Groq hesabındaki anahtarla, bizim mesaj sınırımız olmadan pratik yap. Anahtar yalnızca bu tarayıcıda saklanır.', 'Practise without our message limit, using a key from your Groq account. It is stored only in this browser.')}</p></div>
          <KeyField value={value} onChange={onChange} />
          {status && <div className={cx('note', status.type === 'error' && 'bad', status.type === 'success' && 'ok')} role="status">{status.text}</div>}
          <KeyHelp />
          <Button type="submit" kind="primary" busy={busy}>{L('Doğrula ve devam et', 'Verify and continue')}</Button>
        </form>
        {!keyOnly && <div className="card stack">
          <h3>{t('choiceProTitle')}</h3>
          <ul className="checks">{['choiceProP1', 'choiceProP2', 'choiceProP3'].map((k) => <li key={k}><Icon name="checkmark" size={16} />{t(k)}</li>)}</ul>
          <Button className="push" onClick={onPro}>{L('Pro’ya bak', 'See Pro')}</Button>
        </div>}
      </div>
    </Dialog>
  );
}
export function KeyField({ value, onChange }) {
  const { L } = useText();
  const id = useId();
  const [shown, setShown] = React.useState(false);
  return (
    <div className="field"><span><label htmlFor={id}>{L('Groq API anahtarı', 'Groq API key')}</label></span>
      <div className="with-btn"><input id={id} className="input" type={shown ? 'text' : 'password'} placeholder="gsk_..." autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} /><Button kind="ghost" size="sm" icon={shown ? 'eye-off-outline' : 'eye-outline'} aria-label={shown ? L('Gizle', 'Hide') : L('Göster', 'Show')} onClick={() => setShown(!shown)} /></div>
    </div>
  );
}
export const KeyHelp = () => {
  const { L } = useText();
  return <p className="muted small"><a className="text-link small" href="https://console.groq.com/keys" target="_blank" rel="noreferrer">console.groq.com/keys</a> {L('adresinde ücretsiz oturum aç, “Create API Key” ile anahtar oluştur ve buraya yapıştır.', ': sign in for free, choose “Create API Key” and paste it here.')}</p>;
};

const REASONS_EN = { inappropriate: 'Breaks the community rules', harassment: 'Harassment or insults', spam: 'Spam or advertising', scam: 'Scam or suspicious link', impersonation: 'Fake or copied profile', hate_speech: 'Hate speech or discrimination', sexual_content: 'Inappropriate or explicit content', other: 'Other' };
export function ReportDialog({ open, onClose, name, reasons, reason, onReason, note, onNote, busy, onSubmit }) {
  const { t, L } = useText();
  return (
    <Dialog
      open={open} onClose={busy ? undefined : onClose} title={L(`${name} adlı üyeyi şikayet et`, `Report ${name}`)} width={540}
      footer={<><Button disabled={busy} onClick={onClose}>{t('cancelBtn')}</Button><Button kind="danger" busy={busy} onClick={onSubmit}>{L('Şikayeti gönder', 'Send report')}</Button></>}
    >
      <div className="stack">
        <fieldset className="radios"><legend>{L('Sebep', 'Reason')}</legend>
          {reasons.map((r) => { const id = r.id || r.key; return <label key={id}><input type="radio" name="reason" checked={reason === id} onChange={() => onReason(id)} />{L(r.label, REASONS_EN[id] || r.label)}</label>; })}
        </fieldset>
        <label className="field"><span>{L('Açıklama (isteğe bağlı)', 'Details (optional)')}</span><textarea className="input" maxLength={500} value={note} onChange={(e) => onNote(e.target.value)} /></label>
      </div>
    </Dialog>
  );
}
