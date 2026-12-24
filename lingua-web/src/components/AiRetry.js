// Phone view: the AI could not answer, or someone needs a real person now.
import React from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const box = { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginVertical: 6, padding: 10, borderRadius: 12, borderWidth: 1 };

export function AiRetry({ text, label, onPress, theme }) {
  return (
    <View accessibilityRole="alert" style={[box, { borderColor: 'rgba(239,68,68,0.45)', backgroundColor: 'rgba(239,68,68,0.12)' }]}>
      <Ionicons name="alert-circle-outline" size={16} color="#f87171" />
      <Text style={{ flex: 1, fontSize: 12.5, color: theme.textPrimary }}>{text}</Text>
      <TouchableOpacity onPress={onPress} style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: theme.accent }}>
        <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.onAccent }}>{label}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** One quiet line with one button. */
export function QuietNote({ text, label, onPress, theme }) {
  return (
    <View style={[box, { borderColor: theme.border, backgroundColor: theme.surfaceVariant }]}>
      <Text style={{ flex: 1, fontSize: 12.5, color: theme.textPrimary }}>{text}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={onPress} style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border }}>
        <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.textPrimary }}>{label}</Text>
      </TouchableOpacity>
    </View>
  );
}

export function SupportNote({ text, link, theme }) {
  return (
    <View accessibilityRole="alert" style={[box, { borderColor: 'rgba(56,189,248,0.5)', backgroundColor: 'rgba(56,189,248,0.12)' }]}>
      <Ionicons name="heart-outline" size={16} color="#38bdf8" />
      <Text style={{ flex: 1, fontSize: 12.5, color: theme.textPrimary }}>{text}{link && <> {link.before} <Text accessibilityRole="link" onPress={() => Linking.openURL(link.url)} style={{ fontWeight: '700', textDecorationLine: 'underline' }}>{link.label}</Text></>}</Text>
    </View>
  );
}
