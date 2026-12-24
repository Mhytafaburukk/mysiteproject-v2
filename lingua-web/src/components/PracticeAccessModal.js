// src/components/PracticeAccessModal.js - Side-by-Side Comparison Modal (Free Own Key vs Lingua Pro) + Key Setup
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import LinguaMascot from './LinguaMascot';
import ProBadge from './ProBadge';
import Storage from '../services/storage';
import AIService from '../services/aiService';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import { AccessDialog } from '../web/dialogs';

export default function PracticeAccessModal({
  visible = false,
  exhausted = false,
  initialShowKey = false,
  title = 'Lingua AI',
  subtitle = '',
  theme,
  t,
  onClose,
  onUpgradePro,
  onVerified,
}) {
  const { user } = useAuth();
  const { effectiveUiLang } = useLanguage();
  const isTr = effectiveUiLang !== 'en';

  const [showKeySetup, setShowKeySetup] = useState(Boolean(initialShowKey));
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [status, setStatus] = useState(null);
  const [showMiniHelp, setShowMiniHelp] = useState(false);

  const springScale = useRef(new Animated.Value(0.86)).current;
  const springY = useRef(new Animated.Value(18)).current;

  useEffect(() => {
    if (visible) {
      setShowKeySetup(Boolean(initialShowKey));
      setStatus(null);
      setShowMiniHelp(false);
    }
  }, [visible, initialShowKey]);

  // [web] Separate from the reset above: together, opening the key form reset it to closed at once.
  useEffect(() => {
    if (visible) {
      springScale.setValue(0.84);
      springY.setValue(22);
      Animated.parallel([
        Animated.spring(springScale, {
          toValue: 1,
          tension: 120,
          friction: 7,
          useNativeDriver: true,
        }),
        Animated.spring(springY, {
          toValue: 0,
          tension: 110,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, initialShowKey, showKeySetup]);

  const handleVerifyAndSaveKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setStatus({
        type: 'error',
        text: isTr ? 'Lütfen gsk_ ile başlayan anahtarını yapıştır.' : 'Please paste your gsk_ API key.',
      });
      return;
    }

    setVerifying(true);
    setStatus({
      type: 'info',
      text: isTr ? 'Kontrol ediliyor...' : 'Checking...',
    });

    try {
      const res = await AIService.testGroqApiKey(trimmed);
      if (!res.ok) {
        setStatus({ type: 'error', text: res.message || t('groqInvalidKey') });
        return;
      }

      await Storage.setUserGroqApiKey(user?.username, trimmed);
      await Storage.set(Storage.KEYS.AI_MODEL, 'openai/gpt-oss-120b');
      setApiKeyInput('');
      if (onVerified) onVerified(trimmed);
      if (onClose) onClose(true);
    } catch (_) {
      setStatus({ type: 'error', text: t('groqVerifyError') });
    } finally {
      setVerifying(false);
    }
  };

  const isDesktop = useIsDesktop(); // [web]
  if (isDesktop) {
    return (
      <AccessDialog
        open={Boolean(visible)} keyOnly={initialShowKey} exhausted={exhausted} value={apiKeyInput} onChange={(v) => { setApiKeyInput(v); if (status && status.type !== 'info') setStatus(null); }}
        status={status} busy={verifying} onSave={handleVerifyAndSaveKey} onClose={() => onClose?.(false)} onPro={() => { onClose?.(true); onUpgradePro?.(); }}
      />
    );
  }

  const accent = theme?.accent || '#38bdf8';
  const accentStrong = theme?.accentStrong || '#7dd3fc';
  const isLight = Boolean(theme?.isLight);
  const surface = theme?.surfaceTint1 || 'rgba(15, 23, 42, 0.72)';
  const proSurface = theme?.accentSoft || 'rgba(56, 189, 248, 0.14)';

  const renderCheckRow = (label, color) => (
    <View style={styles.checkRow}>
      <Ionicons name="checkmark-circle" size={14} color={color} style={{ marginTop: 1 }} />
      <Text style={[styles.checkText, { color: theme?.textSecondary || '#cbd5e1' }]}>
        {label}
      </Text>
    </View>
  );

  if (showKeySetup) {
    return (
      <Modal
        visible={Boolean(visible)}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!initialShowKey) {
            setShowKeySetup(false);
          } else if (onClose) {
            onClose(false);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.backdrop}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              if (!initialShowKey) setShowKeySetup(false);
              else if (onClose) onClose(false);
            }}
          />
          <Animated.View
            style={[
              styles.springKeyCard,
              {
                backgroundColor: theme?.surfaceSolid || '#0f172a',
                borderColor: theme?.borderStrong || 'rgba(148, 163, 184, 0.28)',
                transform: [{ scale: springScale }, { translateY: springY }],
              },
            ]}
          >
            <View style={styles.keyTopRow}>
              <View style={styles.keyMascotBadge}>
                <LinguaMascot variant="happy" size={44} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.keyTitle, { color: theme?.textPrimary || '#f8fafc' }]}>
                  {isTr ? 'Yeni API Key Giriniz' : 'Enter New API Key'}
                </Text>
                <Text style={[styles.keySub, { color: theme?.textSecondary || '#94a3b8' }]}>
                  {isTr
                    ? 'Ücretsiz Groq anahtarını gir, kaldığın yerden devam et!'
                    : 'Paste your free Groq key and keep practicing right here!'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  if (!initialShowKey) setShowKeySetup(false);
                  else if (onClose) onClose(false);
                }}
                style={[
                  styles.closeBtn,
                  { backgroundColor: theme?.surfaceVariant || 'rgba(255,255,255,0.08)' },
                ]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={18} color={theme?.textPrimary || '#f8fafc'} />
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.inlineInputWrap,
                {
                  backgroundColor: isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(2, 6, 23, 0.55)',
                  borderColor: theme?.borderStrong || 'rgba(148, 163, 184, 0.26)',
                },
              ]}
            >
              <Ionicons name="key-outline" size={17} color="#fbbf24" style={{ marginRight: 8 }} />
              <TextInput
                style={[styles.inlineInput, { color: theme?.textPrimary || '#f8fafc' }]}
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
              <TouchableOpacity onPress={() => setShowKey(!showKey)} style={{ padding: 5 }}>
                <Ionicons name={showKey ? 'eye-off-outline' : 'eye-outline'} size={17} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            {status && (
              <View
                style={[
                  styles.inlineStatusBox,
                  {
                    backgroundColor:
                      status.type === 'error'
                        ? 'rgba(244, 63, 94, 0.14)'
                        : 'rgba(56, 189, 248, 0.14)',
                    borderColor:
                      status.type === 'error'
                        ? 'rgba(244, 63, 94, 0.45)'
                        : 'rgba(56, 189, 248, 0.4)',
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: status.type === 'error' ? '#fda4af' : accentStrong,
                  }}
                >
                  {status.text}
                </Text>
              </View>
            )}

            <TouchableOpacity
              activeOpacity={0.88}
              disabled={verifying}
              onPress={handleVerifyAndSaveKey}
              style={[styles.inlineSaveBtn, { backgroundColor: accent }, verifying && { opacity: 0.7 }]}
            >
              {verifying ? (
                <ActivityIndicator size="small" color={theme?.onAccent || '#0f172a'} />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={17} color={theme?.onAccent || '#0f172a'} />
                  <Text style={[styles.inlineSaveText, { color: theme?.onAccent || '#0f172a' }]}>
                    {isTr ? 'Kaydet ve Devam Et' : 'Save & Continue'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setShowMiniHelp((v) => !v)}
              style={styles.miniHelpTrigger}
            >
              <Ionicons name="help-circle-outline" size={14} color={accentStrong} />
              <Text style={[styles.miniHelpTriggerText, { color: accentStrong }]}>
                {isTr ? 'Ücretsiz API key nasıl alınır?' : 'How to get a free API key?'}
              </Text>
            </TouchableOpacity>

            {showMiniHelp && (
              <View
                style={[
                  styles.miniHelpBox,
                  {
                    backgroundColor: isLight ? '#f8fafc' : 'rgba(15, 23, 42, 0.7)',
                    borderColor: theme?.borderTint || 'rgba(148, 163, 184, 0.2)',
                  },
                ]}
              >
                <Text style={[styles.miniHelpText, { color: theme?.textSecondary || '#cbd5e1' }]}>
                  {isTr
                    ? '1) console.groq.com/keys adresinden ücretsiz giriş yap → 2) "Create API Key" ile gsk_ anahtarını kopyalayıp yukarı yapıştır.'
                    : '1) Sign in free at console.groq.com/keys → 2) Tap "Create API Key" and paste the gsk_ key above.'}
                </Text>
                <TouchableOpacity
                  onPress={() => Linking.openURL('https://console.groq.com/keys').catch(() => {})}
                  style={styles.miniConsoleLink}
                >
                  <Ionicons name="open-outline" size={13} color={accentStrong} />
                  <Text style={[styles.miniConsoleLinkText, { color: accentStrong }]}>
                    console.groq.com/keys
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  return (
    <Modal
      visible={Boolean(visible)}
      animationType="fade"
      transparent
      onRequestClose={() => onClose && onClose(false)}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme?.surfaceSolid || '#0f172a',
              borderColor: theme?.borderStrong || 'rgba(148, 163, 184, 0.25)',
            },
          ]}
        >
          {/* Header Row */}
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: theme?.textPrimary || '#f8fafc' }]}>
                {exhausted ? t('trialExhaustedBannerTitle') : t('choiceModalHeader')}
              </Text>
              <Text style={[styles.headerSub, { color: theme?.textSecondary || '#94a3b8' }]}>
                {t('trialExhaustedBannerSub')}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => onClose && onClose(false)}
              style={[
                styles.closeBtn,
                { backgroundColor: theme?.surfaceVariant || 'rgba(255,255,255,0.08)' },
              ]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={18} color={theme?.textPrimary || '#f8fafc'} />
            </TouchableOpacity>
          </View>

          {/* Side-by-Side Comparison Cards */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 4 }}>
            <View style={styles.compareRow}>
              {/* Left Card: Free Own Key */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => setShowKeySetup(true)}
                style={[
                  styles.compareCard,
                  {
                    backgroundColor: surface,
                    borderColor: theme?.borderStrong || 'rgba(148, 163, 184, 0.28)',
                  },
                ]}
              >
                <View style={styles.cardHeadBadgeRow}>
                  <View style={[styles.freePill, { backgroundColor: 'rgba(16, 185, 129, 0.16)', borderColor: 'rgba(52, 211, 153, 0.45)' }]}>
                    <Text style={styles.freePillText}>{t('choiceByokBadge')}</Text>
                  </View>
                  <Ionicons name="key-outline" size={16} color={theme?.successStrong || '#34d399'} />
                </View>

                <Text style={[styles.cardTitle, { color: theme?.textPrimary || '#f8fafc' }]}>
                  {t('choiceByokTitle')}
                </Text>

                <View style={styles.bulletsWrap}>
                  {renderCheckRow(t('choiceByokP1'), theme?.successStrong || '#34d399')}
                  {renderCheckRow(t('choiceByokP2'), theme?.successStrong || '#34d399')}
                  {renderCheckRow(t('choiceByokP3'), theme?.successStrong || '#34d399')}
                </View>

                <View
                  style={[
                    styles.cardCtaBtn,
                    {
                      backgroundColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.08)',
                      borderColor: theme?.borderStrong || 'rgba(148, 163, 184, 0.35)',
                    },
                  ]}
                >
                  <Ionicons name="key" size={13} color={theme?.textPrimary || '#f8fafc'} />
                  <Text style={[styles.cardCtaText, { color: theme?.textPrimary || '#f8fafc' }]}>
                    {t('choiceByokCta')}
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Right Card: Lingua Pro (Highlighted Recommended) */}
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => {
                  if (onClose) onClose(true);
                  if (onUpgradePro) onUpgradePro();
                }}
                style={[
                  styles.compareCard,
                  styles.proCompareCard,
                  {
                    backgroundColor: proSurface,
                    borderColor: accent,
                  },
                ]}
              >
                <View style={styles.cardHeadBadgeRow}>
                  <View style={[styles.recPill, { backgroundColor: accent }]}>
                    <Text style={[styles.recPillText, { color: theme?.onAccent || '#0f172a' }]}>
                      {t('choiceProRecBadge')}
                    </Text>
                  </View>
                  <ProBadge small label="PRO" />
                </View>

                <Text style={[styles.cardTitle, { color: theme?.textPrimary || '#f8fafc' }]}>
                  {t('choiceProTitle')}
                </Text>

                <View style={styles.bulletsWrap}>
                  {renderCheckRow(t('choiceProP1'), accentStrong)}
                  {renderCheckRow(t('choiceProP2'), accentStrong)}
                  {renderCheckRow(t('choiceProP3'), accentStrong)}
                </View>

                <View style={[styles.cardCtaBtn, { backgroundColor: accent, borderColor: accent }]}>
                  <Ionicons name="sparkles" size={13} color={theme?.onAccent || '#0f172a'} />
                  <Text style={[styles.cardCtaText, { color: theme?.onAccent || '#0f172a' }]}>
                    {t('choiceProCta')}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeWrap: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  sheet: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    maxHeight: '85%',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '900',
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    lineHeight: 17,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  compareCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  proCompareCard: {
    borderWidth: 1.75,
  },
  cardHeadBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    marginBottom: 10,
  },
  freePill: {
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  freePillText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#34d399',
    letterSpacing: 0.3,
  },
  recPill: {
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  recPillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '900',
    marginBottom: 10,
  },
  bulletsWrap: {
    gap: 7,
    marginBottom: 14,
    flex: 1,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
  },
  checkText: {
    fontSize: 11.2,
    fontWeight: '600',
    lineHeight: 15,
    flex: 1,
  },
  cardCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 9.5,
    paddingHorizontal: 8,
  },
  cardCtaText: {
    fontSize: 12,
    fontWeight: '900',
  },
  springKeyCard: {
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 12,
  },
  keyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  keyMascotBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  keySub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
    lineHeight: 16,
  },
  inlineInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 10,
  },
  inlineInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 9,
  },
  inlineStatusBox: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
  },
  inlineSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    paddingVertical: 12,
  },
  inlineSaveText: {
    fontSize: 14,
    fontWeight: '900',
  },
  miniHelpTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 12,
    paddingVertical: 4,
  },
  miniHelpTriggerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  miniHelpBox: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  miniHelpText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  miniConsoleLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  miniConsoleLinkText: {
    fontSize: 11.5,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
});
