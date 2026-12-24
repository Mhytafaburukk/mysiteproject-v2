// Shown once a day when the streak grows.
import React from 'react';
import { Button, Dialog, Icon, cx, useText } from './ui';

const mascot = require('../../assets/mascot_hero.png');

export default function StreakDialog({ streak, from, today, onClose }) {
  const { t, locale } = useText();
  const monday = new Date(2024, 0, 1); // a Monday
  const day = (i) => new Date(monday.getFullYear(), 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' });
  return (
    <Dialog open onClose={onClose} title={t('streakDoneTitle')} width={480} footer={<Button kind="primary" data-autofocus onClick={onClose}>{t('streakDoneBtn')}</Button>}>
      <div className="stack center">
        <img className="streak-rabbit" src={mascot?.uri || mascot} alt="" />
        <b className="big-level">{streak} {t('daysUnit')}</b>
        <p className="muted">{t('streakDoneSub')}</p>
        <ol className="week">{Array.from({ length: 7 }, (_, i) => <li key={i} className={cx(i >= from && i <= today && 'done', i === today && 'today')}><span>{i >= from && i <= today && <Icon name={i === today ? 'flame' : 'checkmark'} size={16} />}</span>{day(i)}</li>)}</ol>
      </div>
    </Dialog>
  );
}
