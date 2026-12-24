// The notes of the AI friend, for the settings.
import { useEffect, useState } from 'react';
import { FriendNotes } from '../services/friendNotes';

export default function useFriendNotes() {
  const [notes, setNotes] = useState({ on: true, items: [] });
  useEffect(() => { FriendNotes.load().then(setNotes); }, []);
  return {
    ...notes,
    turn: async (on) => setNotes(await FriendNotes.turn(on)),
    remove: async (id) => setNotes(await FriendNotes.remove(id)),
    removeAll: async () => setNotes(await FriendNotes.remove(null)),
  };
}

export const notesTexts = (lang) => (lang === 'tr' ? {
  title: 'Yapay zekânın hatırladıkları',
  about: 'Serbest sohbet ve eğitmen, anlattığın önemli kişi ve olaylardan kısa notlar tutar ve sonra sorar. Notlar yalnızca bu tarayıcıda durur; sohbet ederken yapay zekâya mesajınla birlikte gider. Sağlık, kriz, din, siyaset ve cinsellik kaydedilmez.',
  switch: 'Sohbetlerimden not tut', off: 'Kapalıyken yeni not tutulmaz ve eskiler kullanılmaz. Eskileri aşağıdan silebilirsin.',
  empty: 'Henüz not yok.', remove: 'Notu sil', all: 'Tüm notları sil',
} : {
  title: 'What the AI remembers',
  about: 'Free talk and the tutor keep short notes about important people and events you mention, and ask about them later. The notes stay in this browser; while you chat they go to the AI together with your message. Health, crises, religion, politics and sexuality are never written down.',
  switch: 'Keep notes from my chats', off: 'When off, no new notes are kept and old ones are not used. You can delete old ones below.',
  empty: 'No notes yet.', remove: 'Delete note', all: 'Delete all notes',
});
