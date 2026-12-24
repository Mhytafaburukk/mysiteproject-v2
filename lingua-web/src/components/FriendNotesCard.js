// Phone view of the AI friend's notes.
import React from 'react';
import { Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import useFriendNotes, { notesTexts } from '../hooks/useFriendNotes';

export default function FriendNotesCard({ lang, theme }) {
  const notes = useFriendNotes();
  const x = notesTexts(lang);
  const small = { color: theme.textSecondary, fontSize: 12, lineHeight: 17 };
  return (
    <View style={{ gap: 8, paddingVertical: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="book-outline" size={18} color={theme.accentStrong} />
        <Text style={{ flex: 1, color: theme.textPrimary, fontSize: 13.5, fontWeight: '700' }}>{x.title}</Text>
        <Switch accessibilityLabel={x.switch} value={notes.on} onValueChange={notes.turn} trackColor={{ false: 'rgba(148,163,184,0.3)', true: `${theme.accent}88` }} thumbColor={notes.on ? theme.accent : '#cbd5e1'} />
      </View>
      <Text style={small}>{notes.on ? x.about : x.off}</Text>
      {notes.items.length === 0 && <Text style={small}>{x.empty}</Text>}
      {notes.items.map((n) => (
        <View key={n.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: theme.border }}>
          <Text style={{ flex: 1, color: theme.textPrimary, fontSize: 13 }}>{n.text}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={x.remove} onPress={() => notes.remove(n.id)} style={{ padding: 8 }}><Ionicons name="trash-outline" size={17} color={theme.textSecondary} /></TouchableOpacity>
        </View>
      ))}
      {notes.items.length > 1 && <TouchableOpacity accessibilityRole="button" onPress={notes.removeAll} style={{ alignSelf: 'flex-start', paddingVertical: 6 }}><Text style={{ color: '#f87171', fontSize: 13, fontWeight: '700' }}>{x.all}</Text></TouchableOpacity>}
    </View>
  );
}
