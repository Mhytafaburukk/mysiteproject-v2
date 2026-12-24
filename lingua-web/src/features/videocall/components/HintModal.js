// src/features/videocall/components/HintModal.js - Roleplay Task Hint Modal
import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { useIsDesktop } from '../../../hooks/useWebLayout';
import { HintDialog } from '../../../web/dialogs';

export default function HintModal({ task, onClose, onUseHint, t }) {
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('VideoCall');

  const isDesktop = useIsDesktop(); // [web]
  if (isDesktop) return <HintDialog task={task} onClose={onClose} onUseHint={onUseHint} />;

  return (
    <Modal visible={Boolean(task)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.hintModalSheet,
            theme?.isLight && {
              backgroundColor: theme.modalSurface,
              borderColor: theme.borderStrong,
            },
          ]}
        >
          <View style={styles.hintModalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="bulb" size={20} color="#f59e0b" />
              <Text style={[styles.hintModalTitle, theme?.isLight && { color: theme.textPrimary }]}>
                {t('taskHintTitle')}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={theme?.textSecondary || '#94a3b8'} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.hintTaskGoal, theme?.isLight && { color: theme.textSecondary }]}>
            {t('goalLabel')}: {task?.description}
          </Text>

          <Text style={[styles.hintSectionTitle, theme?.isLight && { color: theme.textSecondary }]}>
            {t('sampleSentencesTitle')}
          </Text>
          {(task?.hints || []).map((hint, idx) => (
            <TouchableOpacity
              key={`hint_${idx}`}
              style={[
                styles.hintSentenceCard,
                theme?.isLight && {
                  backgroundColor: theme.surfaceTint1,
                  borderColor: theme.borderTint,
                },
              ]}
              onPress={() => {
                onClose();
                onUseHint(hint);
              }}
            >
              <Text style={[styles.hintSentenceText, theme?.isLight && { color: theme.textPrimary }]}>
                "{hint}"
              </Text>
              <View style={styles.useHintBadge}>
                <Ionicons name="send-outline" size={14} color={theme?.accentStrong || '#38bdf8'} />
                <Text style={[styles.useHintBadgeText, theme?.isLight && { color: theme.accentStrong }]}>
                  {t('sendDirectlyBtn')}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  hintModalSheet: {
    backgroundColor: '#0f172a',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    gap: 10,
  },
  hintModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hintModalTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '800',
  },
  hintTaskGoal: {
    color: '#cbd5e1',
    fontSize: 13,
    lineHeight: 19,
  },
  hintSectionTitle: {
    color: '#94a3b8',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  hintSentenceCard: {
    backgroundColor: 'rgba(30, 41, 59, 0.75)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    gap: 8,
  },
  hintSentenceText: {
    color: '#f8fafc',
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  useHintBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-end',
  },
  useHintBadgeText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '700',
  },
});
