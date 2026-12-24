// src/components/LanguageModal.js - Modern Language Selection Modal
import React from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import { LanguagePickers, LanguagesDialog } from '../web/dialogs';

export default function LanguageModal({ visible, onClose, inline }) {
  const { nativeLang, learningLang, setLanguages, languages, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);

  const langList = Object.values(languages);

  const handleSelectLearning = (code) => {
    if (code === nativeLang) {
      const fallbackNative = code === 'en' ? 'tr' : 'en';
      setLanguages(fallbackNative, code);
    } else {
      setLanguages(nativeLang, code);
    }
  };

  const handleSelectNative = (code) => {
    if (code === 'en') {
      setLanguages('en', learningLang === 'en' ? 'tr' : (learningLang || 'tr'));
    } else if (code === learningLang) {
      const fallbackLearning = 'en';
      setLanguages(code, fallbackLearning);
    } else if (code !== 'tr' && learningLang === 'tr') {
      setLanguages(code, 'en');
    } else {
      setLanguages(code, learningLang);
    }
  };

  const isDesktop = useIsDesktop(); // [web]
  const pickers = { languages: langList, learningLang, nativeLang, onLearning: handleSelectLearning, onNative: handleSelectNative };
  if (inline) return <LanguagePickers {...pickers} />;
  if (isDesktop) return <LanguagesDialog open={visible} onClose={onClose} {...pickers} />;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.overlay, theme.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
        <LinearGradient
          colors={theme.isLight ? [theme.modalSurface, theme.modalSurface] : ['#16244d', '#0b1226', '#070b18']}
          style={[styles.sheet, { borderColor: theme.borderStrong || theme.borderTint }]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: theme.borderTint }]}>
            <View>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('langPreferenceTitle')}</Text>
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t('langModalCommunityNote')}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, theme.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}
            >
              <Ionicons name="close" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Target Learning Language */}
            <Text style={[styles.sectionTitle, { color: theme.accentStrong }]}>{t('learningLangLabel')}</Text>
            <View style={styles.grid}>
              {langList.map((item) => {
                const isSelected = learningLang === item.code;
                return (
                  <TouchableOpacity
                    key={`learning_${item.code}`}
                    style={[
                      styles.langChip,
                      theme.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
                      isSelected && (theme.isLight
                        ? { borderColor: theme.accent, backgroundColor: theme.surfaceTint3 }
                        : styles.langChipActiveLearning),
                    ]}
                    onPress={() => handleSelectLearning(item.code)}
                  >
                    <Text
                      style={[
                        styles.flag,
                        theme.isLight && { color: theme.accentStrong, backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint },
                      ]}
                    >
                      {item.flag}
                    </Text>
                    <Text
                      style={[
                        styles.langText,
                        { color: isSelected ? theme.textPrimary : theme.textSecondary },
                        isSelected && styles.langTextActive,
                      ]}
                    >
                      {t(`langName_${item.code}`)}
                    </Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={16} color={theme.isLight ? theme.accentStrong : '#38bdf8'} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Native Language */}
            <Text style={[styles.sectionTitle, { marginTop: 20, color: theme.accentStrong }]}>{t('nativeLangLabel')}</Text>
            <View style={styles.grid}>
              {langList.map((item) => {
                const isSelected = nativeLang === item.code;
                return (
                  <TouchableOpacity
                    key={`native_${item.code}`}
                    style={[
                      styles.langChip,
                      theme.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
                      isSelected && (theme.isLight
                        ? { borderColor: theme.success, backgroundColor: theme.successSoft }
                        : styles.langChipActiveNative),
                    ]}
                    onPress={() => handleSelectNative(item.code)}
                  >
                    <Text
                      style={[
                        styles.flag,
                        theme.isLight && { color: theme.accentStrong, backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint },
                      ]}
                    >
                      {item.flag}
                    </Text>
                    <Text
                      style={[
                        styles.langText,
                        { color: isSelected ? theme.textPrimary : theme.textSecondary },
                        isSelected && styles.langTextActive,
                      ]}
                    >
                      {t(`langName_${item.code}`)}
                    </Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={16} color={theme.isLight ? theme.successStrong : '#34d399'} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          {/* Action button */}
          <TouchableOpacity style={[styles.saveBtn, { backgroundColor: theme.accent }]} onPress={onClose}>
            <Text style={[styles.saveBtnText, { color: theme.onAccent }]}>{t('saveApply')}</Text>
          </TouchableOpacity>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.22)',
    maxHeight: '85%',
    padding: 20,
    paddingBottom: 34,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(96, 165, 250, 0.14)',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    color: '#93c5fd',
    marginTop: 2,
    fontWeight: '500',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(30, 48, 92, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#93c5fd',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(19, 30, 60, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    minWidth: '48%',
    flex: 1,
  },
  langChipActiveLearning: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(37, 99, 235, 0.28)',
  },
  langChipActiveNative: {
    borderColor: '#34d399',
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
  },
  flag: {
    fontSize: 10,
    fontWeight: '800',
    color: '#7dd3fc',
    letterSpacing: 0.6,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  langText: {
    fontSize: 13,
    color: '#94a3b8',
    fontWeight: '500',
    flex: 1,
  },
  langTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.2,
  },
});

