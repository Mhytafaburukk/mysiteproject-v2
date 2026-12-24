// The end of a hard talk: no scores, no goals. The corrections are there for those who want them.
import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { laterLabel, laterText } from '../services/aiNotes';

export default function GentleEnd({ visible, fixes = [], open = false, lang, theme, onClose }) {
  const [shown, setShown] = useState(open);
  useEffect(() => { if (visible) setShown(open); }, [visible, open]);
  const tr = lang === 'tr';
  const text = { color: theme.textPrimary, fontSize: 15, lineHeight: 22 };
  const button = (label, onPress, main) => (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={{ paddingVertical: 11, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: main ? theme.accent : theme.border, backgroundColor: main ? theme.accent : 'transparent' }}>
      <Text style={{ fontWeight: '700', color: main ? theme.onAccent : theme.textPrimary }}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(2,6,23,0.65)' }}>
        <View accessibilityLabel={tr ? 'Sohbet bitti' : 'End of the talk'} style={{ width: '100%', maxWidth: 460, maxHeight: '85%', padding: 22, gap: 14, borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.isLight ? '#ffffff' : '#0f1a30' }}>
          <Text style={{ color: theme.textPrimary, fontSize: 19, fontWeight: '700' }}>{tr ? 'Konuştuğumuz iyi oldu' : 'I am glad we talked'}</Text>
          {fixes.length > 0 && !shown && <Text style={text}>{laterText(lang, fixes.length)}</Text>}
          {shown && <ScrollView style={{ flexGrow: 0 }}>{fixes.map((m, i) => (
            <View key={i} style={{ paddingVertical: 10, gap: 3, borderTopWidth: i ? 1 : 0, borderTopColor: theme.border }}>
              <Text style={[text, { opacity: 0.7 }]}>{m.original}</Text>
              <Text style={[text, { fontWeight: '600' }]}>{m.corrected}</Text>
              {Boolean(m.explanation) && <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{m.explanation}</Text>}
            </View>
          ))}</ScrollView>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end' }}>
            {fixes.length > 0 && !shown && button(laterLabel(lang), () => setShown(true))}
            {button(tr ? 'Kapat' : 'Close', onClose, true)}
          </View>
        </View>
      </View>
    </Modal>
  );
}
