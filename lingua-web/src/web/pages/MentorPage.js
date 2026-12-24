// AI mentor: a written conversation with suggestions beside it.
import React from 'react';
import Talk, { TalkNotes, TrialNote } from '../talk';
import { clock } from '../chat';
import { Button, useText } from '../ui';

export default function MentorPage(p) {
  const { t, L } = useText();
  return (
    <Talk
      back={{ to: 'VideoCall' }} icon="school-outline" title={p.title} status={p.thinking ? t('mentorTypingText') : L('Yapay zekâ eğitmenin', 'Your AI tutor')} isPro={p.isPro} serious={p.serious}
      messages={p.messages.map((m) => ({ ...m, time: clock(m.at) }))} thinking={p.thinking} onWord={p.onWord} onTranslate={p.onTranslate} older={p.older}
      note={(p.trial || p.failed || p.support || p.quiet) && <div className="chat-notes"><TalkNotes failed={p.failed} support={p.support} quiet={p.quiet} />{p.trial && <TrialNote compact {...p.trial} />}</div>}
      composer={{ value: p.text, onChange: p.onText, onSend: p.onSend, busy: p.thinking, placeholder: t('mentorInputPlaceholder') }}
    >
      <div className="card stack tight"><h2>{L('Sorabileceklerin', 'Things to ask')}</h2><p className="muted small">{L(`${p.cefr} seviyene göre öneriler. Seçtiğin soru gönderilmeden önce yazı alanına gelir.`, `Suggestions for your level (${p.cefr}). The question appears in the text field first.`)}</p>{p.prompts.map((q) => <button key={q} type="button" className="option" onClick={() => p.onText(q)}><span>{q}</span></button>)}</div>
      {!p.isPro && !p.serious && <div className="card stack tight"><h2>{L('API anahtarı', 'API key')}</h2><p className="muted small">{p.hasKey ? L('Kendi anahtarın kayıtlı. Mesaj sınırı yok.', 'Your own key is saved. There is no message limit.') : L('Kendi ücretsiz Groq anahtarınla sınırsız yazabilirsin.', 'Use your own free Groq key to write without limits.')}</p><Button icon="key-outline" className="fit" onClick={p.onKey}>{p.hasKey ? L('Anahtarı değiştir', 'Change key') : L('Anahtar ekle', 'Add key')}</Button></div>}
    </Talk>
  );
}
