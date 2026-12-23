// src/screens/AuthScreen.js - Login & Register Screen
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  Animated,
  Easing
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import LinguaMascot from '../components/LinguaMascot';
import { startNativeClock, pingPongEase, periodicPulse } from '../utils/smoothClock';
import { useFullPage, useIsDesktop } from '../hooks/useWebLayout';

export default function AuthScreen() {
  const { login, register, checkEmailVerification, resendVerificationEmail } = useAuth();
  const { resetTo } = useNav();
  const { t } = useLanguage();
  const { getPageTheme } = useTheme();
  // [web] The app replaces this screen as soon as the session exists, which can be before login()
  // resolves. Go home at that moment; a later reset would undo a tab the user has already opened.
  const mounted = useRef(true);
  const goHome = () => { if (mounted.current) resetTo('Dashboard'); };
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      resetTo('Dashboard');
    };
  }, []);
  const theme = getPageTheme('Auth');
  useFullPage(); // [web]
  const isDesktop = useIsDesktop(); // [web] two columns from 900px
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pendingVerify, setPendingVerify] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const heroAnim = useRef(new Animated.Value(0)).current;
  const cardAnim = useRef(new Animated.Value(0)).current;
  const highlightsAnim = useRef(new Animated.Value(0)).current;
  const ambientClock = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.stagger(120, [
      Animated.spring(heroAnim, {
        toValue: 1,
        damping: 16,
        stiffness: 175,
        useNativeDriver: true,
      }),
      Animated.spring(cardAnim, {
        toValue: 1,
        damping: 17,
        stiffness: 165,
        useNativeDriver: true,
      }),
      Animated.spring(highlightsAnim, {
        toValue: 1,
        damping: 18,
        stiffness: 160,
        useNativeDriver: true,
      }),
    ]).start();

    const clockLoop = startNativeClock(ambientClock, 3200);
    return () => clockLoop.stop();
  }, []);

  const rippleScale = periodicPulse(ambientClock, 0, 0.72, (p) => 0.92 + (1.48 - 0.92) * (1 - Math.pow(1 - p, 3)));
  const rippleOpacity = periodicPulse(ambientClock, 0, 0.72, (p, active) => (!active ? 0 : 0.45 * (1 - p)));
  const glowOpacity = pingPongEase(ambientClock, { min: 0.16, max: 0.34, freq: 1 });

  const handleSubmit = async () => {
    const trimmedUser = username.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedUser || !password || (isRegister && !trimmedEmail)) {
      Alert.alert('Lingua', t('missingFieldsError'));
      return;
    }

    if (isRegister && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      Alert.alert('Lingua', t('invalidEmailMsg'));
      return;
    }

    if (isRegister && password.length < 6) {
      Alert.alert('Lingua', t('passwordMinLenError'));
      return;
    }

    if (isRegister && password !== confirmPassword) {
      Alert.alert('Lingua', t('passwordMismatchError'));
      return;
    }

    setLoading(true);
    try {
      if (isRegister) {
        const res = await register(trimmedUser, password, trimmedEmail);
        if (res.success && res.needsVerification) {
          setPendingVerify({
            username: res.username || trimmedUser,
            email: res.email || trimmedEmail,
            password,
            mail: res.emailSent ? 'sent' : 'failed', // [web]
            mailError: res.emailError || '',
          });
          setResendCooldown(res.emailSent ? 30 : 0);
        } else if (res.success) {
          goHome();
        } else {
          Alert.alert('Lingua', res.message || 'Registration failed.');
        }
      } else {
        const res = await login(trimmedUser, password);
        if (res.success) {
          goHome();
        } else if (res.needsVerification) {
          setPendingVerify({
            username: res.username || trimmedUser,
            email: res.email || (trimmedUser.includes('@') ? trimmedUser : ''),
            password,
          });
        } else {
          Alert.alert('Lingua', res.message || 'Login failed.');
        }
      }
    } catch (e) {
      Alert.alert('Lingua', e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!pendingVerify) return;
    setLoading(true);
    try {
      const check = await checkEmailVerification(
        pendingVerify.username,
        pendingVerify.email,
        pendingVerify.password
      );
      if (check?.verified) {
        const res = await login(pendingVerify.username, pendingVerify.password);
        if (res.success) {
          setPendingVerify(null);
          goHome();
        } else {
          Alert.alert('Lingua', res.message || t('verifyEmailNotYet'));
          setPendingVerify(null);
        }
      } else {
        Alert.alert(t('verifyEmailTitle'), check?.message || t('verifyEmailNotYet'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerify || resendCooldown > 0) return;
    setLoading(true);
    try {
      const res = await resendVerificationEmail(pendingVerify.email, pendingVerify.password);
      if (res?.alreadyVerified) {
        Alert.alert(t('verifyEmailTitle'), t('emailVerifiedSuccessMsg'));
      } else if (res?.success) {
        setPendingVerify((prev) => prev && { ...prev, mail: 'sent', mailError: '' });
        setResendCooldown(45);
        Alert.alert(t('verifyEmailTitle'), t('verifyEmailResent'));
      } else {
        const mailError = res?.message || t('verifyEmailFailedDesc').replace('{email}', pendingVerify.email);
        setPendingVerify((prev) => prev && { ...prev, mail: 'failed', mailError });
        Alert.alert('Lingua', mailError);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={theme.isLight ? theme.bg : ['#172a5c', '#0b132b', '#050811']}
      locations={[0, 0.42, 1]}
      style={styles.container}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={[styles.scrollContent, isDesktop && styles.scrollContentDesktop]} keyboardShouldPersistTaps="handled">
          {/* Brand Hero */}
          <Animated.View
            style={[
              styles.heroSection,
              isDesktop && styles.heroSectionDesktop,
              {
                opacity: heroAnim,
                transform: [
                  {
                    translateY: heroAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [20, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.heroBadgeStage, isDesktop && styles.heroBadgeStageDesktop]}>
              <Animated.View
                style={[
                  styles.heroAmbientGlow,
                  isDesktop && styles.heroAmbientGlowDesktop,
                  { opacity: glowOpacity },
                ]}
              />
              <Animated.View
                style={[
                  styles.heroRippleRing,
                  isDesktop && styles.heroRippleRingDesktop,
                  {
                    opacity: rippleOpacity,
                    transform: [{ scale: rippleScale }],
                  },
                ]}
              />
              <LinguaMascot key={isDesktop ? 'desktop' : 'phone'} variant="hero" size={isDesktop ? 300 : 126} />
            </View>

            <Text style={[styles.brandTitle, isDesktop && styles.brandTitleDesktop, theme.isLight && { color: theme.textPrimary }]}>Lingua</Text>
            <Text style={[styles.brandSubtitle, isDesktop && styles.brandSubtitleDesktop, theme.isLight && { color: theme.textSecondary }]}>
              Speak beyond borders.
            </Text>
            {isDesktop && (
              <Text style={[styles.brandIntro, theme.isLight && { color: theme.textSecondary }]}>{t('onbHeroSub')}</Text>
            )}
          </Animated.View>

          {/* Card Form */}
          <Animated.View
            style={[
              styles.card,
              isDesktop && styles.cardDesktop,
              theme.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
              {
                opacity: cardAnim,
                transform: [
                  {
                    translateY: cardAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [24, 0],
                    }),
                  },
                ],
              },
            ]}
          >
          {pendingVerify ? (
            <View style={styles.verifyCardWrap}>
              <View style={styles.verifyIconBadge}>
                <Ionicons name="mail-unread-outline" size={30} color="#38bdf8" />
              </View>
              <Text style={styles.verifyTitle}>{t('verifyEmailTitle')}</Text>
              <Text style={styles.verifyDesc}>
                {t({ sent: 'verifyEmailDesc', failed: 'verifyEmailFailedDesc' }[pendingVerify.mail] || 'verifyEmailPendingDesc')
                  .replace('{email}', pendingVerify.email || pendingVerify.username)}
              </Text>
              {!!pendingVerify.mailError && (
                <Text style={styles.verifyError} accessibilityRole="alert">{pendingVerify.mailError}</Text>
              )}

              <TouchableOpacity
                style={[styles.submitBtn, { width: '100%', marginTop: 14 }]}
                onPress={handleCheckVerified}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <LinearGradient
                    colors={['#4f46e5', '#3b82f6']}
                    style={styles.btnGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                  >
                    <Text style={styles.submitText}>{t('verifyEmailCheckBtn')}</Text>
                  </LinearGradient>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.verifySecondaryBtn, resendCooldown > 0 && { opacity: 0.5 }]}
                onPress={handleResendVerification}
                disabled={loading || resendCooldown > 0}
              >
                <Text style={styles.verifySecondaryText}>
                  {t('verifyEmailResendBtn')}{resendCooldown > 0 ? ` (${resendCooldown}s)` : ''}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.verifyBackBtn}
                onPress={() => setPendingVerify(null)}
              >
                <Text style={styles.verifyBackText}>{t('verifyEmailBackBtn')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* Tabs */}
              <View style={[styles.tabBar, theme.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint, borderWidth: 1 }]}>
                <TouchableOpacity
                  style={[styles.tabBtn, !isRegister && (theme.isLight ? { backgroundColor: theme.accent } : styles.tabBtnActive)]}
                  onPress={() => setIsRegister(false)}
                >
                  <Text style={[styles.tabText, theme.isLight && { color: theme.textSecondary }, !isRegister && (theme.isLight ? { color: theme.onAccent, fontWeight: '800' } : styles.tabTextActive)]}>{t('loginTab')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.tabBtn, isRegister && (theme.isLight ? { backgroundColor: theme.accent } : styles.tabBtnActive)]}
                  onPress={() => setIsRegister(true)}
                >
                  <Text style={[styles.tabText, theme.isLight && { color: theme.textSecondary }, isRegister && (theme.isLight ? { color: theme.onAccent, fontWeight: '800' } : styles.tabTextActive)]}>{t('registerTab')}</Text>
                </TouchableOpacity>
              </View>

              {/* Input: Username */}
              <View style={[styles.inputWrap, theme.isLight && { backgroundColor: theme.inputBg, borderColor: theme.borderTint }]}>
                <Ionicons name="person-outline" size={20} color={theme.textSecondary} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, theme.isLight && { color: theme.textPrimary }]}
                  placeholder={t('usernamePlaceholder')}
                  placeholderTextColor={theme.textMuted}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              {/* Input: Email (Register Only) */}
              {isRegister && (
                <View style={[styles.inputWrap, theme.isLight && { backgroundColor: theme.inputBg, borderColor: theme.borderTint }]}>
                  <Ionicons name="mail-outline" size={20} color={theme.textSecondary} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.input, theme.isLight && { color: theme.textPrimary }]}
                    placeholder={t('emailPlaceholderAuth')}
                    placeholderTextColor={theme.textMuted}
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                  />
                </View>
              )}

              {/* Input: Password */}
              <View style={[styles.inputWrap, theme.isLight && { backgroundColor: theme.inputBg, borderColor: theme.borderTint }]}>
                <Ionicons name="lock-closed-outline" size={20} color={theme.textSecondary} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, theme.isLight && { color: theme.textPrimary }]}
                  placeholder={t('passwordPlaceholder')}
                  placeholderTextColor={theme.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeBtn}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={theme.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              {/* Input: Confirm Password (Register Only) */}
              {isRegister && (
                <View style={[styles.inputWrap, theme.isLight && { backgroundColor: theme.inputBg, borderColor: theme.borderTint }]}>
                  <Ionicons name="shield-checkmark-outline" size={20} color={theme.textSecondary} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.input, theme.isLight && { color: theme.textPrimary }]}
                    placeholder={t('confirmPasswordPlaceholder')}
                    placeholderTextColor={theme.textMuted}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showPassword}
                  />
                </View>
              )}

              {/* Submit Button */}
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSubmit}
                disabled={loading}
                activeOpacity={0.8}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <LinearGradient
                    colors={['#4f46e5', '#3b82f6']}
                    style={styles.btnGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                  >
                    <Text style={styles.submitText}>
                      {isRegister ? t('createAccountBtn') : `${t('loginTab')} →`}
                    </Text>
                  </LinearGradient>
                )}
              </TouchableOpacity>
            </>
          )}

          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  scrollContent: {
    padding: 24,
    paddingTop: 60,
    paddingBottom: 40,
    justifyContent: 'center',
    // [web] The background fills the window; below 900px the form keeps its phone width.
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  // [web] 900px and wider: mascot and intro on the left, form on the right.
  scrollContentDesktop: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 72,
    maxWidth: 1120,
    paddingHorizontal: 40,
    paddingVertical: 40,
    paddingTop: 40,
  },
  heroSectionDesktop: { flex: 1, marginBottom: 0 },
  heroBadgeStageDesktop: { width: 320, height: 310, marginBottom: 20 },
  heroAmbientGlowDesktop: { width: 270, height: 270, borderRadius: 135 },
  heroRippleRingDesktop: { width: 220, height: 220, borderRadius: 64 },
  brandTitleDesktop: { fontSize: 56 },
  brandSubtitleDesktop: { fontSize: 20, lineHeight: 28, maxWidth: 460 },
  brandIntro: {
    marginTop: 14,
    maxWidth: 420,
    fontSize: 16,
    lineHeight: 25,
    textAlign: 'center',
    color: '#cbd5e1',
  },
  cardDesktop: { flex: 1, maxWidth: 440, padding: 28 },
  heroSection: {
    alignItems: 'center',
    marginBottom: 32,
  },
  heroBadgeStage: {
    width: 120,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  heroAmbientGlow: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#38bdf8',
  },
  heroRippleRing: {
    position: 'absolute',
    width: 88,
    height: 88,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.7)',
  },
  logoBadge: {
    width: 84,
    height: 84,
    borderRadius: 24,
    padding: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.28)',
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 10,
    overflow: 'hidden',
  },
  logoImage: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
  },
  brandTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.8,
  },
  brandSubtitle: {
    fontSize: 13,
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 280,
    lineHeight: 18,
  },
  card: {
    backgroundColor: 'rgba(30, 41, 59, 0.75)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 15 },
    shadowOpacity: 0.3,
    shadowRadius: 25,
    elevation: 6,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    borderRadius: 14,
    padding: 4,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#4f46e5',
  },
  tabText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginBottom: 14,
    paddingHorizontal: 14,
    height: 52,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: '#ffffff',
    fontSize: 15,
  },
  eyeBtn: {
    padding: 6,
  },
  submitBtn: {
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 8,
  },
  btnGradient: {
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  highlights: {
    marginTop: 30,
    gap: 8,
    alignItems: 'center',
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  highlightItem: {
    color: '#64748b',
    fontSize: 12,
  },
  verifyCardWrap: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  verifyIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  verifyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 6,
  },
  verifyDesc: {
    fontSize: 13,
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 19,
  },
  verifyError: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    color: '#fda4af',
  },
  verifySecondaryBtn: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    width: '100%',
    alignItems: 'center',
  },
  verifySecondaryText: {
    color: '#7dd3fc',
    fontSize: 13,
    fontWeight: '700',
  },
  verifyBackBtn: {
    marginTop: 12,
    paddingVertical: 6,
  },
  verifyBackText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
});

