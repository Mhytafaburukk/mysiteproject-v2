// src/components/GroqApiGate.js - Mandatory Per-Account Groq API Setup & Localized Step-by-Step Guide
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Linking
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Header from './Header';
import Storage from '../services/storage';
import AIService from '../services/aiService';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';

export default function GroqApiGate({
  title = 'Groq API',
  subtitle,
  accentColor = '#38bdf8',
  gradientColors = ['#172a5c', '#0b132b', '#050811'],
  onVerified,
  onBack,
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme();
  const isLightTheme = Boolean(theme?.isLight);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [status, setStatus] = useState(null);

  const setupSteps = [
    { num: '1', title: t('groqStep1Title'), desc: t('groqStep1Desc') },
    { num: '2', title: t('groqStep2Title'), desc: t('groqStep2Desc') },
    { num: '3', title: t('groqStep3Title'), desc: t('groqStep3Desc') },
    { num: '4', title: t('groqStep4Title'), desc: t('groqStep4Desc') },
  ];

  const handleOpenConsole = () => {
    Linking.openURL('https://console.groq.com/keys').catch(() => {
      setStatus({ type: 'error', text: t('groqBrowserError') });
    });
  };

  const handleVerifyAndSave = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setStatus({ type: 'error', text: t('groqPastePrompt') });
      return;
    }

    setVerifying(true);
    setStatus({ type: 'info', text: t('groqVerifying') });

    try {
      const res = await AIService.testGroqApiKey(trimmed);
      if (!res.ok) {
        setStatus({ type: 'error', text: res.message || t('groqInvalidKey') });
        return;
      }

      await Storage.setUserGroqApiKey(user?.username, trimmed);
      await Storage.set(Storage.KEYS.AI_MODEL, 'llama-3.3-70b-versatile');
      setStatus({ type: 'success', text: t('groqVerifiedOpening') });
      if (onVerified) {
        onVerified(trimmed);
      }
    } catch (_) {
      setStatus({ type: 'error', text: t('groqVerifyError') });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <LinearGradient
      colors={theme.bg || gradientColors}
      locations={[0, 0.4, 1]}
      style={styles.container}
    >
      <Header
        title={title}
        subtitle={subtitle || t('groqSetupSub')}
        onBack={onBack}
        gradientColors={theme.header}
        accentColor={theme.accent || accentColor}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.heroCard, isLightTheme && { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={[styles.heroIconWrap, { borderColor: (theme.accent || accentColor) + '55', backgroundColor: (theme.accent || accentColor) + '1A' }]}>
            <Ionicons name="key-outline" size={26} color={theme.accent || accentColor} />
          </View>
          <Text style={[styles.heroTitle, isLightTheme && { color: '#0f172a' }]}>{t('groqRequiredTitle')}</Text>
          <Text style={[styles.heroDesc, isLightTheme && { color: '#475569' }]}>{t('groqRequiredDesc')}</Text>
        </View>

        {/* Adım adım rehber */}
        <View style={[styles.stepsCard, isLightTheme && { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.stepsHeaderRow}>
            <Text style={[styles.stepsHeader, isLightTheme && { color: '#0f172a' }]}>{t('groqStepsTitle')}</Text>
            <TouchableOpacity style={styles.openLinkBtn} onPress={handleOpenConsole} activeOpacity={0.8}>
              <Ionicons name="open-outline" size={14} color={theme.accent || '#38bdf8'} />
              <Text style={[styles.openLinkBtnText, isLightTheme && { color: theme.accent || '#0284c7' }]}>{t('groqOpenConsole')}</Text>
            </TouchableOpacity>
          </View>

          {setupSteps.map((step) => (
            <View key={step.num} style={styles.stepRow}>
              <View style={[styles.stepBadge, { borderColor: (theme.accent || accentColor) + '66', backgroundColor: (theme.accent || accentColor) + '20' }]}>
                <Text style={[styles.stepBadgeText, { color: theme.accent || accentColor }]}>{step.num}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepTitle, isLightTheme && { color: '#0f172a' }]}>{step.title}</Text>
                <Text style={[styles.stepDesc, isLightTheme && { color: '#475569' }]}>{step.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* API Key Giriş Alanı */}
        <View style={[styles.inputCard, isLightTheme && { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.inputLabel, isLightTheme && { color: '#0f172a' }]}>{t('groqInputLabel')}</Text>
          <View style={[styles.inputWrap, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.04)', borderColor: theme.border }]}>
            <Ionicons name="shield-checkmark-outline" size={18} color="#94a3b8" style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.input, isLightTheme && { color: '#0f172a' }]}
              placeholder="gsk_..."
              placeholderTextColor="#64748b"
              value={apiKeyInput}
              onChangeText={(txt) => {
                setApiKeyInput(txt);
                if (status && status.type !== 'info') setStatus(null);
              }}
              secureTextEntry={!showKey}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity onPress={() => setShowKey(!showKey)} style={{ padding: 6 }}>
              <Ionicons name={showKey ? 'eye-off-outline' : 'eye-outline'} size={18} color="#94a3b8" />
            </TouchableOpacity>
          </View>

          {status && (
            <View
              style={[
                styles.statusBox,
                status.type === 'success'
                  ? { backgroundColor: theme.successSoft, borderColor: theme.success }
                  : status.type === 'error'
                  ? { backgroundColor: theme.dangerSoft, borderColor: theme.danger }
                  : { backgroundColor: theme.infoSoft, borderColor: theme.info },
              ]}
            >
              <Ionicons
                name={
                  status.type === 'success'
                    ? 'checkmark-circle-outline'
                    : status.type === 'error'
                    ? 'alert-circle-outline'
                    : 'information-circle-outline'
                }
                size={16}
                color={
                  status.type === 'success'
                    ? theme.successStrong
                    : status.type === 'error'
                    ? theme.dangerStrong
                    : theme.infoStrong
                }
              />
              <Text
                style={[
                  styles.statusText,
                  {
                    color:
                      status.type === 'success'
                        ? theme.successStrong
                        : status.type === 'error'
                        ? theme.dangerStrong
                        : theme.infoStrong,
                  },
                ]}
              >
                {status.text}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={[styles.verifyBtn, verifying && { opacity: 0.7 }]}
            onPress={handleVerifyAndSave}
            disabled={verifying}
            activeOpacity={0.85}
          >
            <View
              style={[
                styles.verifyBtnGrad,
                { backgroundColor: theme.accent },
              ]}
            >
              {verifying ? (
                <ActivityIndicator size="small" color={theme.onAccent} />
              ) : (
                <>
                  <Ionicons name="checkmark-done-outline" size={18} color={theme.onAccent} style={{ marginRight: 6 }} />
                  <Text style={[styles.verifyBtnText, { color: theme.onAccent }]}>{t('groqVerifyContinue')}</Text>
                </>
              )}
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 14 },
  heroCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  heroIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 6,
  },
  heroDesc: {
    fontSize: 12.5,
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 18,
  },
  stepsCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.18)',
    gap: 12,
  },
  stepsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  stepsHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
    flex: 1,
  },
  openLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  openLinkBtnText: { fontSize: 11, fontWeight: '700', color: '#38bdf8' },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: { fontSize: 12, fontWeight: '800' },
  stepTitle: { fontSize: 13, fontWeight: '700', color: '#f8fafc' },
  stepDesc: { fontSize: 12, color: '#94a3b8', lineHeight: 17, marginTop: 2 },
  inputCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    gap: 12,
  },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#e2e8f0' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(2, 6, 23, 0.75)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    paddingHorizontal: 12,
    height: 48,
  },
  input: { flex: 1, color: '#ffffff', fontSize: 13.5 },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusInfo: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  statusSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  statusError: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  statusText: { flex: 1, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  verifyBtn: { borderRadius: 14, overflow: 'hidden' },
  verifyBtnGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  verifyBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});
