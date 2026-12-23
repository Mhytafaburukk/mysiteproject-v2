// [web] Card content for proving an e-mail address.
//   mode "signup":  e-mail -> code (or link) -> username and password -> account
//   mode "account": code for an existing account that was never verified
// Until the last step nothing exists on the server except a hashed, short-lived code.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLanguage } from '../context/LanguageContext';
import Storage from '../services/storage';
import { completeSignup, sendVerification, startSignup, verifyAccountCode, verifySignup } from '../services/accountApi';
import { clearMailLink, peekMailLink } from '../../web/lib/mailLink';

export default function SignupSteps({ mode = 'signup', email: givenEmail = '', theme, styles: s, onDone, onBack }) {
  const { t, nativeLang } = useLanguage();
  const link = useRef(mode === 'signup' ? peekMailLink('signup') : null).current;
  const [step, setStep] = useState(link ? 'link' : mode === 'account' ? 'code' : 'email');
  const [email, setEmail] = useState(givenEmail);
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const challengeId = useRef('');
  const grant = useRef(''); // the permit to finish; kept in memory only

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const lang = nativeLang === 'tr' ? 'tr' : 'en';
  const run = async (action) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); } finally { setBusy(false); }
  };

  const sendMail = (again = false) => run(async () => {
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) { setError(t('invalidEmailMsg')); return; }
    const res = mode === 'account' ? await sendVerification('', lang) : await startSignup(address, lang);
    if (res.alreadyVerified) { await onDone(); return; }
    if (!res.success) {
      if (res.retryAfterSec) setWait(Math.min(res.retryAfterSec, 3600));
      setError(res.message);
      return;
    }
    challengeId.current = res.challengeId || '';
    setEmail(address);
    setCode('');
    setSent(true);
    setWait(res.resendAfterSec || 60);
    setStep('code');
    if (again) setNotice(t('verifyEmailResent'));
  });

  const accept = (res) => {
    grant.current = res.grant;
    setEmail(res.email);
    setStep('details');
  };

  const checkCode = () => run(async () => {
    if (mode === 'account') {
      const res = await verifyAccountCode(code);
      if (res.verified) await onDone();
      else setError(res.message || t('verifyEmailNotYet'));
      return;
    }
    const res = await verifySignup({ challengeId: challengeId.current, code });
    if (res.success) accept(res); else setError(res.message);
  });

  const useLink = () => run(async () => {
    const res = await verifySignup(link);
    clearMailLink();
    if (res.success) { accept(res); return; }
    setStep('email');
    setError(res.message);
  });

  const create = () => run(async () => {
    if (!username.trim() || !password) { setError(t('missingFieldsError')); return; }
    if (password.length < 6) { setError(t('passwordMinLenError')); return; }
    if (password !== repeat) { setError(t('passwordMismatchError')); return; }
    const res = await completeSignup({
      grant: grant.current, email, username: username.trim(), password,
      nativeLang: await Storage.get('@app_native_lang', 'tr'), learningLang: await Storage.get('@app_learning_lang', 'en'),
    });
    if (res.success) { grant.current = ''; await onDone({ email, password }); return; }
    if (res.code === 'GRANT_INVALID') { grant.current = ''; setStep('email'); }
    setError(res.message);
  });

  const light = theme.isLight;
  const field = (icon, props, extra = null) => (
    <View style={[s.inputWrap, light && { backgroundColor: theme.inputBg, borderColor: theme.borderTint }]}>
      <Ionicons name={icon} size={20} color={theme.textSecondary} style={s.inputIcon} />
      <TextInput style={[s.input, light && { color: theme.textPrimary }]} placeholderTextColor={theme.textMuted} autoCapitalize="none" autoCorrect={false} accessibilityLabel={props.placeholder} {...props} />
      {extra}
    </View>
  );
  const button = (label, onPress, disabled = false) => (
    <TouchableOpacity style={[s.submitBtn, local.full, disabled && { opacity: 0.6 }]} onPress={onPress} disabled={busy || disabled} activeOpacity={0.85}>
      <LinearGradient colors={['#4f46e5', '#3b82f6']} style={s.btnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
        {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={s.submitText}>{label}</Text>}
      </LinearGradient>
    </TouchableOpacity>
  );
  const heading = (icon, title, text) => (
    <View style={s.verifyCardWrap}>
      <View style={s.verifyIconBadge}><Ionicons name={icon} size={30} color="#38bdf8" /></View>
      <Text style={[s.verifyTitle, light && { color: theme.textPrimary }]}>{title}</Text>
      <Text style={[s.verifyDesc, light && { color: theme.textSecondary }]}>{text}</Text>
    </View>
  );
  const messages = (
    <>
      {!!error && <Text style={[s.verifyError, light && { color: '#be123c' }]} accessibilityRole="alert">{error}</Text>}
      {!!notice && <Text style={local.notice} accessibilityRole="alert">{notice}</Text>}
    </>
  );
  const back = (label, onPress) => (
    <TouchableOpacity style={[s.verifyBackBtn, local.center]} onPress={onPress} disabled={busy}><Text style={s.verifyBackText}>{label}</Text></TouchableOpacity>
  );

  if (step === 'link') {
    return (
      <View>
        {heading('mail-open-outline', t('verifyEmailTitle'), t('signupLinkDesc'))}
        {messages}
        {button(t('signupLinkBtn'), useLink)}
      </View>
    );
  }
  if (step === 'code') {
    return (
      <View>
        {heading('mail-unread-outline', t('verifyEmailTitle'), t(sent ? 'signupCodeDesc' : 'signupPendingDesc').replace('{email}', email))}
        {sent && field('keypad-outline', {
          placeholder: t('signupCodePlaceholder'), value: code, maxLength: 6, keyboardType: 'number-pad', autoComplete: 'one-time-code',
          onChangeText: (v) => setCode(v.replace(/\D/g, '')), onSubmitEditing: () => code.length === 6 && checkCode(),
        })}
        {messages}
        {sent && button(t('signupVerifyBtn'), checkCode, code.length !== 6)}
        <TouchableOpacity style={[s.verifySecondaryBtn, wait > 0 && { opacity: 0.5 }]} onPress={() => sendMail(sent)} disabled={busy || wait > 0}>
          <Text style={s.verifySecondaryText}>{t(sent ? 'signupResendBtn' : 'signupSendBtn')}{wait > 0 ? ` (${wait}s)` : ''}</Text>
        </TouchableOpacity>
        {mode === 'signup'
          ? back(t('signupChangeEmail'), () => { setStep('email'); setError(''); setNotice(''); })
          : back(t('verifyEmailBackBtn'), onBack)}
      </View>
    );
  }
  if (step === 'details') {
    return (
      <View>
        {heading('checkmark-circle-outline', t('signupDetailsTitle'), t('signupDetailsDesc').replace('{email}', email))}
        {field('person-outline', { placeholder: t('usernamePlaceholder'), value: username, onChangeText: setUsername, maxLength: 40, autoComplete: 'username' })}
        {field('lock-closed-outline', { placeholder: t('passwordPlaceholder'), value: password, onChangeText: setPassword, secureTextEntry: !showPassword, autoComplete: 'new-password' }, (
          <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={s.eyeBtn}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        ))}
        {field('shield-checkmark-outline', { placeholder: t('confirmPasswordPlaceholder'), value: repeat, onChangeText: setRepeat, secureTextEntry: !showPassword, autoComplete: 'new-password', onSubmitEditing: create })}
        {messages}
        {button(t('createAccountBtn'), create)}
      </View>
    );
  }
  return (
    <View>
      <Text style={[s.verifyDesc, local.intro, light && { color: theme.textSecondary }]}>{t('signupEmailDesc')}</Text>
      {field('mail-outline', { placeholder: t('emailPlaceholderAuth'), value: email, onChangeText: setEmail, keyboardType: 'email-address', autoComplete: 'email', onSubmitEditing: () => sendMail() })}
      {messages}
      {button(`${t('signupSendBtn')}${wait > 0 ? ` (${wait}s)` : ''}`, () => sendMail(), wait > 0)}
    </View>
  );
}

const local = StyleSheet.create({
  full: { width: '100%' },
  center: { alignItems: 'center' },
  intro: { marginBottom: 16 },
  notice: { marginTop: 10, fontSize: 13, lineHeight: 19, textAlign: 'center', color: '#34d399' },
});
