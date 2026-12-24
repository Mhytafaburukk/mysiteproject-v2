// src/screens/ProfileScreen.js - Clean Profile (Languages, Settings, Danger Zone & Modern Alerts - Saved Words Removed)
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  TextInput,
  Modal,
  Animated,
  Easing,
  Switch,
  ActivityIndicator,
  Keyboard,
  Linking
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import Header from '../components/Header';
import LanguageModal from '../components/LanguageModal';
import LearnedWordsModal from '../components/LearnedWordsModal';
import ModernAlertModal from '../components/ModernAlertModal';
import ProBadge from '../components/ProBadge';
import ProAuraBackground from '../components/ProAuraBackground';
import FriendNotesCard from '../components/FriendNotesCard'; // [web]
import ListeningVoicePicker from '../components/ListeningVoicePicker';
import { showDialog } from '../../web/lib/dialog';
import ProfilePage from '../web/pages/ProfilePage';
import { AlertDialog } from '../web/dialogs';
import { useIsDesktop } from '../hooks/useWebLayout';
import AdService from '../services/adService';
import { getUserAvatar, CARTOON_AVATARS } from '../utils/avatar';

let ImagePicker = null;
try {
  ImagePicker = require('expo-image-picker');
} catch (e) {
  // Not installed yet
}

// [web] The notices below are written in English in the app.
const ALERT_TITLES_TR = {
  'Invalid Email': ['Geçersiz e-posta'], 'Email Update Failed': ['E-posta güncellenemedi'], 'Verification Pending': ['Doğrulama bekleniyor'], 'Could Not Resend': ['Yeniden gönderilemedi'],
  'Avatar Updated': ['Fotoğraf güncellendi', 'Yeni profil fotoğrafın kaydedildi.'], 'Photo Error': ['Fotoğraf seçilemedi', 'Başka bir fotoğraf dene.'], 'Permission Required': ['İzin gerekiyor', 'Fotoğraf seçebilmek için izin ver.'],
};

export default function ProfileScreen() {
  const {
    user,
    isPro,
    knownWords,
    streak,
    followers,
    following,
    deleteAccount,
    logout,
    updateProfilePic,
    updateBio,
    updateEmail,
    verifyProfileEmail,
    resendProfileEmailVerification,
    toggleCommunityVisibility,
    aiConsentEnabled,
    toggleAiConsent,
    notificationsEnabled,
    toggleNotifications
  } = useAuth();

  const proRingSpin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isPro) return undefined;
    const loop = Animated.loop(
      Animated.timing(proRingSpin, {
        toValue: 1,
        duration: 4500,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [isPro]);

  const proRingRotate = proRingSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const { nativeLang, learningLang, languages, t, effectiveUiLang } = useLanguage();
  const isTr = effectiveUiLang === 'tr';
  const {
    getPageTheme,
    getPageThemeId,
    applyThemeToAll,
    themeMode,
    toggleThemeMode,
    THEME_PRESETS,
  } = useTheme();
  const theme = getPageTheme('Profile');
  const { navigate, resetTo } = useNav();
  const isDesktop = useIsDesktop(); // [web]

  // Saved words tab removed as requested; only Languages & Settings remain
  const [activeTab, setActiveTab] = useState('settings');
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [learnedModalVisible, setLearnedModalVisible] = useState(false);
  const [avatarModalVisible, setAvatarModalVisible] = useState(false);
  const [customAvatar, setCustomAvatar] = useState(getUserAvatar(user));
  const [bioInput, setBioInput] = useState(user?.bio || '');
  const [displayedBio, setDisplayedBio] = useState(user?.bio || '');
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioSavedNotice, setBioSavedNotice] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [selectedThemePage, setSelectedThemePage] = useState('ALL');
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [checkingEmailVerify, setCheckingEmailVerify] = useState(false);
  const [resendingEmailVerify, setResendingEmailVerify] = useState(false);
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [emailNotice, setEmailNotice] = useState('');

  // Modern Custom Alerts (Logout, Delete Account 2-Step Confirmation, Theme Lock, Info)
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [deleteStep1Modal, setDeleteStep1Modal] = useState(false);
  const [deleteStep2Modal, setDeleteStep2Modal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [modernAlert, setModernAlert] = useState({
    visible: false,
    title: '',
    message: '',
    icon: 'information-circle-outline',
    iconColor: '#38bdf8',
    confirmText: 'OK',
    cancelText: null,
    onConfirm: null,
  });

  const showAlert = ({
    title,
    message,
    icon = 'information-circle-outline',
    iconColor = '#38bdf8',
    confirmText = 'OK',
    cancelText = null,
    onConfirm = null,
  }) => {
    setModernAlert({
      visible: true,
      title,
      message,
      icon,
      iconColor,
      confirmText,
      cancelText,
      onConfirm,
    });
  };

  const DELETE_WORD = isTr ? 'SİL' : 'DELETE'; // [web]
  const canDelete = (isTr ? ['SİL', 'SIL', 'DELETE'] : ['DELETE']).includes(deleteConfirmInput.trim().replace(/i/g, isTr ? 'İ' : 'I').toUpperCase());
  const nativeMeta = languages[nativeLang] || languages.tr;
  const learningMeta = languages[learningLang] || languages.en;

  useEffect(() => {
    if (user) {
      setCustomAvatar(getUserAvatar(user));
      setDisplayedBio(user.bio || '');
      if (!isEditingBio) {
        setBioInput(user.bio || '');
      }
      if (!isEditingEmail) {
        setEmailInput(user.email || '');
      }
    }
  }, [user]);

  const handleSaveBio = async () => {
    Keyboard.dismiss();
    const trimmed = (bioInput || '').trim();
    setDisplayedBio(trimmed);
    setBioInput(trimmed);
    setIsEditingBio(false);
    await updateBio(trimmed);
    setBioSavedNotice(t('bioSavedMsg'));
    setTimeout(() => setBioSavedNotice(''), 3000);
  };

  const handleSaveEmail = async () => {
    Keyboard.dismiss();
    const clean = (emailInput || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      showAlert({
        title: 'Invalid Email',
        message: t('invalidEmailMsg'),
        icon: 'mail-unread-outline',
        iconColor: '#f59e0b',
      });
      return;
    }
    setSavingEmail(true);
    try {
      const res = await updateEmail(clean);
      if (res?.success) {
        setIsEditingEmail(false);
        setOtpCodeInput('');
        setEmailInput(res.email || clean);
        const msg = res.emailVerified
          ? t('emailVerifiedSuccessMsg')
          : res.verificationSent
            ? t('emailVerifySentMsg')
            : t('emailSavedMsg');
        setEmailNotice(msg);
        setTimeout(() => setEmailNotice(''), 5000);
      } else {
        showAlert({
          title: 'Email Update Failed',
          message: res?.message || t('invalidEmailMsg'),
          icon: 'alert-circle-outline',
          iconColor: '#f43f5e',
        });
      }
    } catch (err) {
      showAlert({
        title: 'Email Update Failed',
        message: err?.message || t('invalidEmailMsg'),
        icon: 'alert-circle-outline',
        iconColor: '#f43f5e',
      });
    } finally {
      setSavingEmail(false);
    }
  };

  const handleCheckEmailVerify = async (explicitOtp = '') => {
    if (checkingEmailVerify) return;
    Keyboard.dismiss();
    const cleanCode = String(explicitOtp || '').trim().replace(/\s+/g, '');
    setCheckingEmailVerify(true);
    try {
      const res = await verifyProfileEmail(cleanCode);
      if (res?.sessionEnded) {
        showDialog(t('verifyEmailTitle'), t('signupSignInAgain')); // [web]
      } else if (res?.verified) {
        setOtpCodeInput('');
        setEmailNotice(t('emailVerifiedSuccessMsg'));
        setTimeout(() => setEmailNotice(''), 4500);
      } else {
        showAlert({
          title: 'Verification Pending',
          message: res?.message || t('verifyEmailNotYet'),
          icon: 'time-outline',
          iconColor: '#f59e0b',
        });
      }
    } finally {
      setCheckingEmailVerify(false);
    }
  };

  const handleResendEmailVerify = async () => {
    if (resendingEmailVerify) return;
    setResendingEmailVerify(true);
    try {
      const res = await resendProfileEmailVerification();
      if (res?.success) {
        setEmailNotice(res?.alreadyVerified ? t('emailVerifiedSuccessMsg') : t('verifyEmailResent'));
        setTimeout(() => setEmailNotice(''), 4500);
      } else {
        showAlert({
          title: 'Could Not Resend',
          message: res?.message || t('invalidEmailMsg'),
          icon: 'alert-circle-outline',
          iconColor: '#f43f5e',
        });
      }
    } finally {
      setResendingEmailVerify(false);
    }
  };

  const handlePickFromGallery = async () => {
    if (!ImagePicker) {
      showAlert({
        title: 'Choose Avatar Illustration',
        message: 'Please select one of the avatar illustrations below.',
        icon: 'images-outline',
      });
      return;
    }

    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permissionResult.granted === false) {
        showAlert({
          title: 'Permission Required',
          message: 'Please grant photo library access to pick an image.',
          icon: 'lock-closed-outline',
          iconColor: '#f59e0b',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.4,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const imageUri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
        setCustomAvatar(imageUri);
        await updateProfilePic(imageUri);
        setAvatarModalVisible(false);
        showAlert({
          title: 'Avatar Updated',
          message: 'Your profile photo has been updated.',
          icon: 'checkmark-circle-outline',
          iconColor: '#34d399',
        });
      }
    } catch (err) {
      showAlert({
        title: 'Photo Error',
        message: 'Could not select the photo.',
        icon: 'alert-circle-outline',
        iconColor: '#f43f5e',
      });
    }
  };

  const handleSelectCartoon = async (uri) => {
    setCustomAvatar(uri);
    await updateProfilePic(uri);
    setAvatarModalVisible(false);
  };

  const handleExecuteDeleteAccount = async () => {
    if (deletingAccount) return;
    setDeletingAccount(true);
    try {
      await deleteAccount();
      setDeleteStep2Modal(false);
      resetTo('Dashboard');
    } catch (e) {
      setDeleteStep2Modal(false);
      showAlert({
        title: 'Silme Başarısız',
        message: e?.message || 'Hesap silinirken bir hata oluştu. Lütfen tekrar deneyin.',
        icon: 'alert-circle-outline',
        iconColor: '#f43f5e',
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleOpenPrivacyOptions = async () => {
    const res = await AdService.showPrivacyOptionsForm();
    if (res?.shown) {
      showAlert({
        title: 'Tercihler Güncellendi',
        message: 'Reklam ve gizlilik tercihleriniz güncellendi.',
        icon: 'shield-checkmark-outline',
        iconColor: '#34d399',
      });
    } else {
      showAlert({
        title: t('privacyCardTitle'),
        message: t('adPreferencesNotNeeded'),
        icon: 'information-circle-outline',
        iconColor: '#38bdf8',
      });
    }
  };

  const handleExecuteLogout = async () => {
    setLogoutModalVisible(false);
    await logout();
    resetTo('Dashboard');
  };

  // [web] Desktop: sections on the left, content on the right.
  if (isDesktop) {
    return (
      <>
        <ProfilePage
          {...{ knownWords, streak, followers, following, notificationsEnabled, toggleNotifications, aiConsentEnabled, toggleAiConsent, toggleCommunityVisibility, savingEmail, checkingEmailVerify, resendingEmailVerify, emailNotice, deletingAccount }}
          avatar={customAvatar} avatars={CARTOON_AVATARS} pickingAvatar={avatarModalVisible} onPickAvatar={setAvatarModalVisible} onUpload={handlePickFromGallery} onAvatar={handleSelectCartoon}
          bio={{ text: isEditingBio ? bioInput : displayedBio, saved: displayedBio, notice: bioSavedNotice, onChange: (v) => { setIsEditingBio(true); setBioInput(v); }, onSave: handleSaveBio, onReset: () => { setIsEditingBio(false); setBioInput(displayedBio); } }}
          email={{ text: isEditingEmail ? emailInput : user?.email || '', editing: isEditingEmail, onChange: (v) => { setIsEditingEmail(true); setEmailInput(v); }, onSave: handleSaveEmail, onReset: () => { setIsEditingEmail(false); setEmailInput(user?.email || ''); } }}
          code={otpCodeInput} onCode={(v) => setOtpCodeInput(v.replace(/\D/g, '').slice(0, 6))} onVerify={handleCheckEmailVerify} onResend={handleResendEmailVerify}
          theme={{ presets: THEME_PRESETS, current: getPageThemeId('Profile'), mode: themeMode, onMode: toggleThemeMode, onPick: applyThemeToAll }}
          onPrivacyOptions={handleOpenPrivacyOptions} onLogout={() => setLogoutModalVisible(true)} onDelete={() => { setDeleteConfirmInput(''); setDeleteStep1Modal(true); }}
        />
        {logoutModalVisible && <AlertDialog title={t('logout')} message={isTr ? 'Bu tarayıcıdaki oturumun kapatılacak.' : 'You will be signed out in this browser.'} icon="log-out-outline" destructive confirmText={t('logout')} cancelText={t('cancelBtn')} onCancel={() => setLogoutModalVisible(false)} onConfirm={handleExecuteLogout} />}
        {deleteStep1Modal && (
          <AlertDialog
            title={isTr ? 'Hesabını silmek istiyor musun?' : 'Delete your account?'} icon="warning-outline" destructive confirmText={isTr ? 'Devam et' : 'Continue'} cancelText={t('cancelBtn')}
            message={isTr ? 'Profilin, öğrendiğin kelimeler, serin, mesajların ve medya dosyaların kalıcı olarak silinir. Bu işlem geri alınamaz.' : 'Your profile, learned words, streak, messages and media files are permanently erased. This cannot be undone.'}
            onCancel={() => setDeleteStep1Modal(false)} onConfirm={() => { setDeleteStep1Modal(false); setDeleteStep2Modal(true); }}
          />
        )}
        {deleteStep2Modal && (
          <AlertDialog
            title={isTr ? 'Son onay' : 'Final confirmation'} icon="trash-outline" destructive loading={deletingAccount} confirmText={t('yesDeleteBtn')} cancelText={t('cancelBtn')}
            message={isTr ? `@${user?.username} hesabını kalıcı olarak silmek için aşağıya ${DELETE_WORD} yaz.` : `Type ${DELETE_WORD} below to permanently erase @${user?.username}.`}
            onCancel={() => { setDeleteStep2Modal(false); setDeleteConfirmInput(''); }} onConfirm={() => { if (canDelete) handleExecuteDeleteAccount(); }} confirmDisabled={!canDelete}
          >
            <input className="input" data-autofocus aria-label={DELETE_WORD} autoComplete="off" value={deleteConfirmInput} onChange={(e) => setDeleteConfirmInput(e.target.value)} />
          </AlertDialog>
        )}
        {modernAlert.visible && <AlertDialog title={ALERT_TITLES_TR[modernAlert.title] && isTr ? ALERT_TITLES_TR[modernAlert.title][0] : modernAlert.title} message={(isTr && ALERT_TITLES_TR[modernAlert.title]?.[1]) || modernAlert.message} icon={modernAlert.icon} confirmText={modernAlert.confirmText} cancelText={modernAlert.cancelText} onCancel={() => setModernAlert((s) => ({ ...s, visible: false }))} onConfirm={() => (modernAlert.onConfirm || (() => setModernAlert((s) => ({ ...s, visible: false }))))()} />}
      </>
    );
  }

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.38, 1]}
      style={styles.container}
    >
      <ProAuraBackground active={isPro || Boolean(theme?.animated)} theme={theme} />
      <Header
        title={t('profile')}
        subtitle={`@${user?.username || 'user'}`}
        gradientColors={theme.header}
        accentColor={theme.accent}
        showProfileAvatar={false}
        rightElement={
          <TouchableOpacity
            onPress={() => setLogoutModalVisible(true)}
            style={styles.headerLogoutBtn}
          >
            <Ionicons name="log-out-outline" size={19} color="#f43f5e" />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Profil Kartı ── */}
        <LinearGradient
          colors={theme.isLight ? [theme.surfaceTint1, theme.surfaceTint1] : theme.header}
          style={[styles.profileHeroCard, { borderColor: theme.borderTint || theme.border }]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <View style={styles.avatarContainer}>
            {isPro ? (
              <View style={styles.proAvatarStage}>
                <Animated.View
                  style={[styles.proAvatarHaloWrap, { transform: [{ rotate: proRingRotate }] }]}
                >
                  <LinearGradient
                    colors={['#f59e0b', '#ec4899', '#8b5cf6', '#38bdf8', '#34d399']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.proAvatarHalo}
                  />
                </Animated.View>
                <Image
                  source={{ uri: customAvatar }}
                  style={[styles.avatarImage, { borderWidth: 2, borderColor: '#0f172a' }]}
                />
              </View>
            ) : (
              <Image source={{ uri: customAvatar }} style={styles.avatarImage} />
            )}
            <TouchableOpacity
              style={styles.editAvatarBtn}
              onPress={() => setAvatarModalVisible(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="camera" size={16} color="#ffffff" />
            </TouchableOpacity>
          </View>

          <View style={[styles.userNameRow, { marginBottom: 14 }]}>
            <Text style={[styles.profileName, { color: theme.textPrimary }]}>{user?.username || 'Learner'}</Text>
            <Ionicons name="checkmark-circle" size={18} color={theme.infoStrong} style={{ marginLeft: 4 }} />
            <ProBadge small label="PRO" onPress={() => navigate('Pro')} style={{ marginLeft: 8 }} />
          </View>

          {/* İstatistikler */}
          <View
            style={[
              styles.statsRow,
              {
                backgroundColor: theme.surfaceTint2 || theme.surfaceVariant,
                borderWidth: 1,
                borderColor: theme.borderTint || theme.border,
              },
            ]}
          >
            <TouchableOpacity
              style={styles.statBox}
              onPress={() => setLearnedModalVisible(true)}
              activeOpacity={0.75}
            >
              <Text style={[styles.statNumber, { color: theme.textPrimary }]}>{knownWords}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('knownWordsLabel')}</Text>
            </TouchableOpacity>
            <View style={[styles.statDivider, { backgroundColor: theme.borderTint || theme.border }]} />
            <View style={styles.statBox}>
              <Text style={[styles.statNumber, { color: theme.textPrimary }]}>{followers.length}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('followers')}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: theme.borderTint || theme.border }]} />
            <View style={styles.statBox}>
              <Text style={[styles.statNumber, { color: theme.textPrimary }]}>{following.length}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('following')}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: theme.borderTint || theme.border }]} />
            <View style={styles.statBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={[styles.statNumber, { color: theme.accentStrong }]}>{streak}</Text>
                <Ionicons name="flame-outline" size={15} color={theme.accentStrong} />
              </View>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('streak')}</Text>
            </View>
          </View>
        </LinearGradient>

        {/* ── Görünür Hakkımda (About Me) Kartı ── */}
        <View style={[styles.aboutMeCard, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}>
          <View style={styles.aboutMeHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="document-text-outline" size={16} color={theme.accentStrong} />
              <Text style={[styles.aboutMeCardTitle, { color: theme.textPrimary }]}>{t('aboutMeTitle')}</Text>
            </View>
            {!isEditingBio && (
              <TouchableOpacity
                style={[styles.editBioPill, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}
                onPress={() => {
                  setBioInput(displayedBio);
                  setIsEditingBio(true);
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="create-outline" size={13} color={theme.accentStrong} />
                <Text style={[styles.editBioPillText, { color: theme.accentStrong }]}>{t('editBioBtn')}</Text>
              </TouchableOpacity>
            )}
          </View>

          {isEditingBio ? (
            <View style={styles.bioEditWrap}>
              <TextInput
                style={[
                  styles.bioTextInput,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.borderTint || theme.border,
                    color: theme.textPrimary,
                  },
                ]}
                value={bioInput}
                onChangeText={setBioInput}
                placeholder={t('aboutMePlaceholder')}
                placeholderTextColor={theme.textMuted}
                multiline
                maxLength={160}
              />
              <View style={styles.bioEditFooter}>
                <Text style={[styles.bioCounterText, { color: theme.textSecondary }]}>{bioInput.length}/160</Text>
                <View style={styles.bioActionsRow}>
                  <TouchableOpacity
                    style={[styles.bioCancelBtn, { backgroundColor: theme.surfaceTint2, borderWidth: 1, borderColor: theme.borderTint || theme.border }]}
                    onPress={() => {
                      setBioInput(displayedBio);
                      setIsEditingBio(false);
                    }}
                  >
                    <Text style={[styles.bioCancelText, { color: theme.textSecondary }]}>{t('cancelBtn')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.bioSaveBtn, { backgroundColor: theme.success }]} onPress={handleSaveBio}>
                    <Ionicons name="checkmark" size={14} color={theme.onSuccess} style={{ marginRight: 4 }} />
                    <Text style={[styles.bioSaveText, { color: theme.onSuccess }]}>{t('saveBioBtn')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => {
                setBioInput(displayedBio);
                setIsEditingBio(true);
              }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.aboutMeBodyText,
                  { color: displayedBio.trim() ? theme.textPrimary : theme.textMuted },
                  !displayedBio.trim() && styles.aboutMePlaceholderText,
                ]}
              >
                {displayedBio.trim() ? displayedBio : t('aboutMePlaceholder')}
              </Text>
            </TouchableOpacity>
          )}

          {bioSavedNotice ? <Text style={[styles.bioSavedNoticeText, { color: theme.successStrong }]}>{bioSavedNotice}</Text> : null}
        </View>

        {/* ── E-posta Adresi Kartı ── */}
        <View style={[styles.aboutMeCard, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}>
          <View style={styles.aboutMeHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
              <Ionicons name="mail-outline" size={16} color={theme.accentStrong} />
              <Text style={[styles.aboutMeCardTitle, { color: theme.textPrimary }]}>{t('emailCardTitle')}</Text>
              {!!user?.email && (
                <View
                  style={[
                    styles.emailVerifiedBadge,
                    user?.emailVerified
                      ? { backgroundColor: theme.successSoft, borderColor: theme.success }
                      : { backgroundColor: theme.warningSoft, borderColor: theme.warning },
                  ]}
                >
                  <Ionicons
                    name={user?.emailVerified ? 'checkmark-circle' : 'time-outline'}
                    size={11}
                    color={user?.emailVerified ? theme.successStrong : theme.warningStrong}
                  />
                  <Text
                    style={[
                      styles.emailVerifiedBadgeText,
                      { color: user?.emailVerified ? theme.successStrong : theme.warningStrong },
                    ]}
                  >
                    {user?.emailVerified ? t('emailVerifiedBadge') : t('emailUnverifiedBadge')}
                  </Text>
                </View>
              )}
            </View>
            {!isEditingEmail && (
              <TouchableOpacity
                style={[styles.editBioPill, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}
                onPress={() => {
                  setEmailInput(user?.email || '');
                  setIsEditingEmail(true);
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="create-outline" size={13} color={theme.accentStrong} />
                <Text style={[styles.editBioPillText, { color: theme.accentStrong }]}>{t('editBioBtn')}</Text>
              </TouchableOpacity>
            )}
          </View>

          {isEditingEmail ? (
            <View style={styles.bioEditWrap}>
              <TextInput
                style={[
                  styles.bioTextInput,
                  {
                    minHeight: 44,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.borderTint || theme.border,
                    color: theme.textPrimary,
                  },
                ]}
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder={t('emailPlaceholder')}
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />
              <View style={styles.bioEditFooter}>
                <View />
                <View style={styles.bioActionsRow}>
                  <TouchableOpacity
                    style={[styles.bioCancelBtn, { backgroundColor: theme.surfaceTint2, borderWidth: 1, borderColor: theme.borderTint || theme.border }]}
                    onPress={() => {
                      setEmailInput(user?.email || '');
                      setIsEditingEmail(false);
                    }}
                  >
                    <Text style={[styles.bioCancelText, { color: theme.textSecondary }]}>{t('cancelBtn')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.bioSaveBtn, { backgroundColor: theme.success }, savingEmail && { opacity: 0.7 }]}
                    onPress={handleSaveEmail}
                    disabled={savingEmail}
                    activeOpacity={0.8}
                  >
                    {savingEmail ? (
                      <ActivityIndicator size="small" color={theme.onSuccess} style={{ marginRight: 5 }} />
                    ) : (
                      <Ionicons name="checkmark" size={14} color={theme.onSuccess} style={{ marginRight: 4 }} />
                    )}
                    <Text style={[styles.bioSaveText, { color: theme.onSuccess }]}>{t('emailSaveBtn')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  setEmailInput(user?.email || '');
                  setIsEditingEmail(true);
                }}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.aboutMeBodyText,
                    { color: user?.email ? theme.textPrimary : theme.textMuted },
                    !user?.email && styles.aboutMePlaceholderText,
                  ]}
                >
                  {user?.email || t('emailNotSet')}
                </Text>
              </TouchableOpacity>

              {!!user?.email && !user?.emailVerified && (
                <View style={[styles.emailVerifyPanel, { backgroundColor: theme.warningSoft, borderColor: theme.warning }]}>
                  <Text style={[styles.emailVerifyHintText, { color: theme.warningStrong }]}>{t('emailPendingVerifyHint')}</Text>
                  <View style={styles.emailOtpRow}>
                    <TextInput
                      style={[
                        styles.emailOtpInput,
                        {
                          color: theme.textPrimary,
                          backgroundColor: theme.surfaceTint1,
                          borderColor: theme.borderTint || theme.border,
                        },
                      ]}
                      value={otpCodeInput}
                      onChangeText={(txt) => setOtpCodeInput(txt.replace(/[^0-9]/g, '').slice(0, 6))}
                      placeholder="6 haneli kod"
                      placeholderTextColor={theme.textMuted}
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                    <TouchableOpacity
                      style={[
                        styles.emailOtpBtn,
                        { backgroundColor: theme.accent || '#38bdf8' },
                        (checkingEmailVerify || otpCodeInput.length < 6) && { opacity: 0.65 },
                      ]}
                      onPress={() => handleCheckEmailVerify(otpCodeInput)}
                      disabled={checkingEmailVerify || otpCodeInput.length < 6}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.emailOtpBtnText, { color: theme.accentText || '#050811' }]}>Kodu Onayla</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.emailVerifyBtnsRow}>
                    <TouchableOpacity
                      style={[styles.emailVerifyPrimaryBtn, { backgroundColor: theme.success }, checkingEmailVerify && { opacity: 0.7 }]}
                      onPress={() => handleCheckEmailVerify('')}
                      disabled={checkingEmailVerify}
                      activeOpacity={0.8}
                    >
                      {checkingEmailVerify ? (
                        <ActivityIndicator size="small" color={theme.onSuccess} />
                      ) : (
                        <Ionicons name="checkmark-circle-outline" size={14} color={theme.onSuccess} />
                      )}
                      <Text style={[styles.emailVerifyPrimaryText, { color: theme.onSuccess }]}>{t('emailCheckVerifiedBtn')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.emailVerifySecondaryBtn, resendingEmailVerify && { opacity: 0.7 }]}
                      onPress={handleResendEmailVerify}
                      disabled={resendingEmailVerify}
                      activeOpacity={0.8}
                    >
                      {resendingEmailVerify ? (
                        <ActivityIndicator size="small" color="#7dd3fc" />
                      ) : (
                        <Ionicons name="send-outline" size={13} color="#7dd3fc" />
                      )}
                      <Text style={styles.emailVerifySecondaryText}>{t('emailResendBtn')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {emailNotice ? <Text style={styles.bioSavedNoticeText}>{emailNotice}</Text> : null}
        </View>

        {/* ── 2 Clean Tabs: Settings & Languages (Saved Words removed from Profile) ── */}
        <View style={[styles.tabsContainer, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}>
          {[
            { key: 'settings', icon: 'settings-outline', label: t('settings') },
            { key: 'languages', icon: 'globe-outline', label: t('languagesTab') },
          ].map(tab => (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabButton, activeTab === tab.key && { backgroundColor: theme.accent }]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Ionicons
                name={tab.icon}
                size={16}
                color={activeTab === tab.key ? theme.onAccent : theme.textSecondary}
              />
              <Text
                style={[
                  styles.tabButtonText,
                  { color: theme.textSecondary },
                  activeTab === tab.key && { color: theme.onAccent, fontWeight: '700' },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── TAB: LANGUAGES ── */}
        {activeTab === 'languages' && (
          <View style={styles.tabContent}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{t('langPreference')}</Text>
            <View style={[styles.langCard, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}>
              <View style={styles.langRow}>
                <View style={[styles.langIconBadge, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}>
                  <Ionicons name="compass-outline" size={19} color={theme.accentStrong} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.langType, { color: theme.textSecondary }]}>{t('learningLang')}</Text>
                  <View style={styles.langValueRow}>
                    <View style={[styles.langCodePill, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}>
                      <Text style={[styles.langCodePillText, { color: theme.accentStrong }]}>{learningMeta.flag}</Text>
                    </View>
                    <Text style={[styles.langName, { color: theme.textPrimary }]}>{t(`langName_${learningLang}`)}</Text>
                  </View>
                </View>
              </View>
              <View style={[styles.langDivider, { backgroundColor: theme.borderTint || theme.border }]} />
              <View style={styles.langRow}>
                <View style={[styles.langIconBadge, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}>
                  <Ionicons name="globe-outline" size={19} color={theme.accentStrong} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.langType, { color: theme.textSecondary }]}>{t('nativeLang')}</Text>
                  <View style={styles.langValueRow}>
                    <View style={[styles.langCodePill, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}>
                      <Text style={[styles.langCodePillText, { color: theme.accentStrong }]}>{nativeMeta.flag}</Text>
                    </View>
                    <Text style={[styles.langName, { color: theme.textPrimary }]}>{t(`langName_${nativeLang}`)}</Text>
                  </View>
                </View>
              </View>
              <TouchableOpacity style={[styles.ctaBtn, { backgroundColor: theme.accent }]} onPress={() => setLangModalVisible(true)}>
                <Ionicons name="swap-horizontal" size={18} color={theme.onAccent} style={{ marginRight: 6 }} />
                <Text style={[styles.ctaBtnText, { color: theme.onAccent }]}>{t('changeLanguages')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── TAB: SETTINGS & DANGER ZONE ── */}
        {activeTab === 'settings' && (
          <View style={styles.tabContent}>
            <Text style={[styles.sectionTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{t('settings')}</Text>

            {/* Lingua Pro & Weekly Digest Card */}
            <View style={[styles.settingsCard, { backgroundColor: theme.card, borderColor: theme.border }, isPro && { borderColor: 'rgba(167, 139, 250, 0.45)' }]}>
              <View style={styles.themeCardHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ProBadge small label="PRO" />
                  <Text style={[styles.settingsLabel, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{t('proTitle')}</Text>
                </View>
                <TouchableOpacity onPress={() => navigate('Pro')} style={styles.resetThemeBtn}>
                  <Text style={[styles.resetThemeText, { color: '#059669' }]}>
                    {isPro ? t('proActiveBannerTitle') : t('proComingSoon')}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity accessibilityRole="button" style={styles.weeklyPreviewPill} onPress={() => navigate('Pro')} activeOpacity={0.8}>
                <Ionicons name="card-outline" size={14} color="#a78bfa" />
                <Text style={styles.weeklyPreviewPillText}>{isPro ? (effectiveUiLang === 'tr' ? 'Aboneliği yönet / iptal et' : 'Manage or cancel subscription') : (effectiveUiLang === 'tr' ? 'Ücretsiz ve Pro’yu karşılaştır' : 'Compare Free and Pro')}</Text>
                <Ionicons name="chevron-forward" size={13} color="#a78bfa" />
              </TouchableOpacity>
            </View>

            {/* Per-Page Theme Selection */}
            <View style={[styles.settingsCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.themeCardHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="color-palette-outline" size={18} color={theme.accent} />
                  <Text style={[styles.settingsLabel, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{t('themeSelectionTitle')}</Text>
                </View>
                <TouchableOpacity
                  onPress={toggleThemeMode}
                  activeOpacity={0.82}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: theme.surfaceTint2,
                    borderWidth: 1,
                    borderColor: theme.borderTint || theme.border,
                  }}
                >
                  <Ionicons
                    name={themeMode === 'light' ? 'sunny' : 'moon'}
                    size={13}
                    color={theme.accentStrong}
                  />
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.accentStrong }}>
                    {themeMode === 'light'
                      ? (effectiveUiLang === 'tr' ? 'Açık' : 'Light')
                      : (effectiveUiLang === 'tr' ? 'Koyu' : 'Dark')}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.settingsSub, { color: theme.textSecondary }]}>
                {effectiveUiLang === 'tr'
                  ? 'Tüm uygulama için renk temasını seçin ve Açık / Koyu modu değiştirin.'
                  : 'Choose a color theme for the whole app and switch Light / Dark mode.'}
                {!isPro ? ` ${t('proThemeLockedNote')}` : ''}
              </Text>

              <View style={styles.themePresetsGrid}>
                {THEME_PRESETS.map((preset) => {
                  const isSelected = getPageThemeId('Profile') === preset.id;
                  const locked = Boolean(preset.isPro && !isPro);

                  return (
                    <TouchableOpacity
                      key={preset.id}
                      style={[
                        styles.themePresetTile,
                        theme?.isLight && {
                          backgroundColor: theme.surfaceTint2,
                          borderColor: theme.borderTint,
                        },
                        isSelected && { borderColor: theme.accent, backgroundColor: theme.surfaceTint3 },
                        locked && { opacity: 0.78 },
                      ]}
                      onPress={() => {
                        if (locked) {
                          showAlert({
                            title: 'Pro Animated Theme',
                            message: t('proThemeLockedNote'),
                            icon: 'sparkles',
                            iconColor: '#a855f7',
                            confirmText: 'OK',
                            onConfirm: () => setModernAlert((s) => ({ ...s, visible: false })),
                          });
                          return;
                        }
                        applyThemeToAll(preset.id);
                      }}
                      activeOpacity={0.8}
                    >
                      <LinearGradient
                        colors={preset.bg}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[styles.themeSwatch, { borderColor: preset.accent }]}
                      >
                        {preset.animated ? (
                          <Ionicons name="sparkles" size={12} color={preset.accent} />
                        ) : (
                          <View style={[styles.themeSwatchDot, { backgroundColor: preset.accent }]} />
                        )}
                      </LinearGradient>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.themePresetName, { color: theme.textPrimary }]} numberOfLines={1}>
                          {preset.name}
                        </Text>
                        {preset.animated && (
                          <Text style={[styles.animTagText, { color: preset.accent }]}>
                            {t('proThemeAnimTag')}
                          </Text>
                        )}
                      </View>
                      {locked ? (
                        <View style={styles.lockTagPill}>
                          <Ionicons name="lock-closed" size={10} color="#fbbf24" />
                        </View>
                      ) : (
                        isSelected && (
                          <Ionicons name="checkmark-circle" size={16} color={preset.accent} />
                        )
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* ── GİZLİLİK, COMMUNITY GÖRÜNÜRLÜĞÜ & YAPAY ZEKA VERİ İZNİ ── */}
            <View
              style={[
                styles.dangerZoneCard,
                {
                  backgroundColor: theme.surfaceTint1,
                  borderColor: theme.borderTint || theme.border,
                  marginBottom: 14,
                },
              ]}
            >
              <View style={styles.dangerZoneHeader}>
                <View style={[styles.dangerIconBadge, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={theme.accentStrong} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.dangerZoneTitle, { color: theme.textPrimary }]}>
                    {t('privacyCardTitle')}
                  </Text>
                </View>
              </View>

              <View style={[styles.proPrefRow, { paddingVertical: 6 }]}>
                <Ionicons name="people-outline" size={18} color={theme.accentStrong} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.proPrefTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>
                    {t('communityVisibilityTitle')}
                  </Text>
                  <Text style={[styles.proPrefSub, Boolean(theme?.isLight) && { color: '#475569' }]} numberOfLines={2}>
                    {t('communityVisibilityDesc')}
                  </Text>
                </View>
                <Switch
                  value={user?.showInCommunity !== false}
                  onValueChange={(val) => toggleCommunityVisibility?.(val)}
                  trackColor={{ false: 'rgba(148,163,184,0.3)', true: `${theme.accent}88` }}
                  thumbColor={user?.showInCommunity !== false ? theme.accent : '#cbd5e1'}
                />
              </View>

              <View style={[styles.proPrefRow, { paddingVertical: 6 }]}>
                <Ionicons name="notifications-outline" size={18} color={theme.accentStrong} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.proPrefTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>
                    {isTr ? 'Bildirimler' : 'Notifications'}
                  </Text>
                  <Text style={[styles.proPrefSub, Boolean(theme?.isLight) && { color: '#475569' }]} numberOfLines={2}>
                    {isTr
                      ? 'Mesajlar, seri hatırlatmaları ve yönetici duyuruları'
                      : 'Messages, streak reminders & announcements'}
                  </Text>
                </View>
                <Switch
                  value={notificationsEnabled !== false}
                  onValueChange={(val) => toggleNotifications?.(val)}
                  trackColor={{ false: 'rgba(148,163,184,0.3)', true: `${theme.accent}88` }}
                  thumbColor={notificationsEnabled !== false ? theme.accent : '#cbd5e1'}
                />
              </View>

              <View style={[styles.proPrefRow, { paddingVertical: 6 }]}>
                <Ionicons name="sparkles-outline" size={18} color={theme.accentStrong} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.proPrefTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>
                    {t('aiConsentToggleTitle')}
                  </Text>
                  <Text style={[styles.proPrefSub, Boolean(theme?.isLight) && { color: '#475569' }]} numberOfLines={2}>
                    {t('aiConsentToggleDesc')}
                  </Text>
                </View>
                <Switch
                  value={aiConsentEnabled !== false}
                  onValueChange={(val) => toggleAiConsent?.(val)}
                  trackColor={{ false: 'rgba(148,163,184,0.3)', true: `${theme.accent}88` }}
                  thumbColor={aiConsentEnabled !== false ? theme.accent : '#cbd5e1'}
                />
              </View>

              <FriendNotesCard lang={effectiveUiLang} theme={theme} />

              <ListeningVoicePicker variant="row" />

              <View
                style={{
                  marginTop: 8,
                  paddingTop: 6,
                  borderTopWidth: 1,
                  borderTopColor: theme.borderTint || theme.border || 'rgba(148,163,184,0.16)',
                  gap: 6,
                }}
              >
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 9,
                    paddingHorizontal: 10,
                    borderRadius: 11,
                    backgroundColor: theme.surfaceTint2 || 'rgba(148,163,184,0.08)',
                    borderWidth: 1,
                    borderColor: theme.borderTint || theme.border || 'rgba(148,163,184,0.16)',
                  }}
                  onPress={() => Linking.openURL('https://linguaweb.onrender.com/privacy').catch(() => {})}
                  activeOpacity={0.85}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Ionicons name="document-text-outline" size={16} color={theme.accentStrong} />
                    <Text
                      style={[styles.dangerDeleteBtnText, { color: theme.accentStrong, fontSize: 12.5 }]}
                      numberOfLines={1}
                    >
                      {t('privacyPolicyBtn')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={theme.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 9,
                    paddingHorizontal: 10,
                    borderRadius: 11,
                    backgroundColor: theme.surfaceTint2 || 'rgba(148,163,184,0.08)',
                    borderWidth: 1,
                    borderColor: theme.borderTint || theme.border || 'rgba(148,163,184,0.16)',
                  }}
                  onPress={handleOpenPrivacyOptions}
                  activeOpacity={0.85}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Ionicons name="options-outline" size={16} color={theme.accentStrong} />
                    <Text
                      style={[styles.dangerDeleteBtnText, { color: theme.accentStrong, fontSize: 12.5 }]}
                      numberOfLines={1}
                    >
                      {t('adPreferencesBtn')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>

            <View
              style={[
                styles.dangerZoneCard,
                {
                  backgroundColor: theme.surfaceTint1,
                  borderColor: theme.borderTint || theme.border,
                },
              ]}
            >
              <View style={styles.dangerZoneHeader}>
                <View style={[styles.dangerIconBadge, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
                  <Ionicons name="warning-outline" size={18} color={theme.accentStrong} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.dangerZoneTitle, { color: theme.accentStrong }]}>TEHLİKELİ BÖLGE</Text>
                  <Text style={[styles.dangerZoneSubtitle, { color: theme.textSecondary }]}>
                    Geri alınamaz hesap işlemleri
                  </Text>
                </View>
              </View>

              <Text style={[styles.dangerZoneDesc, { color: theme.textSecondary }]}>
                Hesabınızı sildiğinizde kimlik doğrulama kaydınız, profiliniz, kelime geçmişiniz, seri bilginiz, mesajlarınız ve medya dosyalarınız kalıcı olarak silinir. Bu işlem geri alınamaz.
              </Text>

              <TouchableOpacity
                style={[
                  styles.dangerDeleteBtn,
                  {
                    backgroundColor: theme.accentSoft,
                    borderColor: theme.accent,
                  },
                  deletingAccount && { opacity: 0.6 },
                ]}
                onPress={() => {
                  setDeleteConfirmInput('');
                  setDeleteStep1Modal(true);
                }}
                disabled={deletingAccount}
                activeOpacity={0.85}
              >
                <Ionicons name="trash-outline" size={16} color={theme.accentStrong} style={{ marginRight: 6 }} />
                <Text style={[styles.dangerDeleteBtnText, { color: theme.accentStrong }]}>
                  {deletingAccount ? t('deletingText') : t('deleteAccount')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
            </ScrollView>

            {/* Language Selection Modal */}
            <LanguageModal visible={langModalVisible} onClose={() => setLangModalVisible(false)} />

            {/* Learned Words Modal */}
            <LearnedWordsModal
              visible={learnedModalVisible}
              onClose={() => setLearnedModalVisible(false)}
            />

            {/* Avatar Picker Modal */}
            <Modal visible={avatarModalVisible} transparent animationType="slide">
              <View style={[styles.modalOverlay, theme.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
                <View style={[styles.avatarModalSheet, theme.isLight && { backgroundColor: theme.modalSurface, borderColor: theme.borderStrong }]}>
                  <View style={styles.avatarModalHeader}>
                    <Text style={[styles.avatarModalTitle, { color: theme.textPrimary }]}>{t('changeAvatarTitle')}</Text>
                    <TouchableOpacity onPress={() => setAvatarModalVisible(false)}>
                      <Ionicons name="close" size={22} color={theme.textPrimary} />
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={[styles.galleryPickBtn, theme.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint }]}
                    onPress={handlePickFromGallery}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.galleryIconWrap, theme.isLight && { backgroundColor: theme.surfaceTint2 }]}>
                      <Ionicons name="images-outline" size={22} color={theme.isLight ? theme.accentStrong : '#38bdf8'} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.galleryPickTitle, { color: theme.textPrimary }]}>{t('pickFromGalleryTitle')}</Text>
                      <Text style={[styles.galleryPickSub, { color: theme.textSecondary }]}>{t('pickFromGallerySub')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                  </TouchableOpacity>

                  <View style={styles.modalDividerRow}>
                    <View style={[styles.modalDividerLine, theme.isLight && { backgroundColor: theme.borderTint }]} />
                    <Text style={[styles.modalDividerText, { color: theme.textSecondary }]}>{t('orPickCartoon')}</Text>
                    <View style={[styles.modalDividerLine, theme.isLight && { backgroundColor: theme.borderTint }]} />
                  </View>

                  <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
                    <View style={styles.avatarPresetsGrid}>
                      {CARTOON_AVATARS.map((uri, idx) => (
                        <TouchableOpacity
                          key={`cartoon_${idx}`}
                          style={[
                            styles.avatarPresetItem,
                            theme.isLight && { backgroundColor: theme.surfaceTint2 },
                            customAvatar === uri && { borderColor: theme.accent }
                          ]}
                          onPress={() => handleSelectCartoon(uri)}
                        >
                          <Image source={{ uri }} style={styles.avatarPresetImg} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                </View>
              </View>
            </Modal>

            {/* Modern Logout Confirmation Modal */}
            <ModernAlertModal
              visible={logoutModalVisible}
              title={t('logout')}
              message={t('logoutConfirmDesc')}
              icon="log-out-outline"
              destructive
              confirmText={t('logout')}
              cancelText={t('cancelBtn')}
              onCancel={() => setLogoutModalVisible(false)}
              onConfirm={handleExecuteLogout}
            />

            {/* Step 1: Delete Account Warning Modal */}
            <ModernAlertModal
              visible={deleteStep1Modal}
              title="Are you sure you want to delete your account?"
              message="All of your learned words, streaks, and chat history will be permanently erased. Do you really want to continue to final confirmation?"
              icon="warning-outline"
              destructive
              confirmText="Continue"
              cancelText={t('cancelBtn')}
              onCancel={() => setDeleteStep1Modal(false)}
              onConfirm={() => {
                setDeleteStep1Modal(false);
                setDeleteStep2Modal(true);
              }}
            />

            {/* Step 2: Final Safeguard Delete Account Modal */}
            <ModernAlertModal
              visible={deleteStep2Modal}
              title="Final Confirmation: Delete Account"
              message={`Type DELETE below to permanently erase @${user?.username || 'account'}.`}
              icon="trash-outline"
              destructive
              loading={deletingAccount}
              confirmText={t('yesDeleteBtn')}
              cancelText={t('cancelBtn')}
              onCancel={() => {
                setDeleteStep2Modal(false);
                setDeleteConfirmInput('');
              }}
              onConfirm={() => {
                if (deleteConfirmInput.trim().toUpperCase() !== 'DELETE') {
                  return;
                }
                handleExecuteDeleteAccount();
              }}
            >
              <TextInput
                style={styles.deleteSafeguardInput}
                placeholder="Type DELETE to confirm"
                placeholderTextColor="#64748b"
                value={deleteConfirmInput}
                onChangeText={setDeleteConfirmInput}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </ModernAlertModal>

            {/* Generic Modern Alert Modal */}
            <ModernAlertModal
              visible={modernAlert.visible}
              title={modernAlert.title}
              message={modernAlert.message}
              icon={modernAlert.icon}
              iconColor={modernAlert.iconColor}
              confirmText={modernAlert.confirmText}
              cancelText={modernAlert.cancelText}
              onCancel={() => setModernAlert((s) => ({ ...s, visible: false }))}
              onConfirm={() => {
                if (modernAlert.onConfirm) {
                  modernAlert.onConfirm();
                } else {
                  setModernAlert((s) => ({ ...s, visible: false }));
                }
              }}
            />
          </LinearGradient>
        );
}

        const styles = StyleSheet.create({
          container: {flex: 1, backgroundColor: '#050811' },
        scrollContent: {padding: 16, paddingBottom: 40 },
        headerLogoutBtn: {
          width: 34, height: 34, borderRadius: 17,
        backgroundColor: 'rgba(244,63,94,0.15)',
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: 'rgba(244,63,94,0.3)',
  },
        profileHeroCard: {
          borderRadius: 24, padding: 22, alignItems: 'center',
        borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.22)',
        marginBottom: 18,
  },
        avatarContainer: {position: 'relative', marginBottom: 12 },
        proAvatarStage: {
          width: 98,
        height: 98,
        alignItems: 'center',
        justifyContent: 'center',
  },
        proAvatarHaloWrap: {
          position: 'absolute',
        width: 98,
        height: 98,
        borderRadius: 49,
        padding: 3.5,
  },
        proAvatarHalo: {
          flex: 1,
        borderRadius: 49,
  },
        avatarImage: {
          width: 90, height: 90, borderRadius: 45,
        borderWidth: 3, borderColor: '#38bdf8', backgroundColor: '#1e293b',
  },
        editAvatarBtn: {
          position: 'absolute', bottom: 0, right: 0,
        backgroundColor: '#0284c7', width: 28, height: 28,
        borderRadius: 14, alignItems: 'center', justifyContent: 'center',
        borderWidth: 2, borderColor: '#0f172a',
  },
        userNameRow: {flexDirection: 'row', alignItems: 'center' },
        profileName: {fontSize: 20, fontWeight: '800', color: '#ffffff' },
        aboutMeCard: {
          backgroundColor: 'rgba(19, 28, 46, 0.9)',
        borderRadius: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.25)',
        marginBottom: 18,
        gap: 10,
  },
        aboutMeHeader: {
          flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
  },
        aboutMeCardTitle: {
          fontSize: 14,
        fontWeight: '700',
        color: '#ffffff',
  },
        aboutMeBodyText: {
          fontSize: 14,
        color: '#e2e8f0',
        lineHeight: 20,
  },
        aboutMePlaceholderText: {
          color: '#64748b',
        fontStyle: 'italic',
  },
        editBioPill: {
          flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: 'rgba(56, 189, 248, 0.12)',
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.32)',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 10,
  },
        editBioPillText: {fontSize: 11, fontWeight: '700', color: '#38bdf8' },
        bioEditWrap: {width: '100%', gap: 8, marginTop: 2 },
        bioTextInput: {
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.38)',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        color: '#ffffff',
        fontSize: 13.5,
        minHeight: 64,
        textAlignVertical: 'top',
  },
        bioEditFooter: {
          flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
  },
        bioCounterText: {
          fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
  },
        bioActionsRow: {flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
        bioCancelBtn: {
          paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.08)',
  },
        bioCancelText: {color: '#94a3b8', fontSize: 12, fontWeight: '600' },
        bioSaveBtn: {
          flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 10,
        backgroundColor: '#10b981',
  },
        bioSaveText: {color: '#ffffff', fontSize: 12, fontWeight: '700' },
        bioSavedNoticeText: {color: '#10b981', fontSize: 11, marginTop: 4, fontWeight: '600' },
        emailVerifiedBadge: {
          flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 8,
        borderWidth: 1,
  },
        emailVerifiedBadgeOk: {
          backgroundColor: 'rgba(16, 185, 129, 0.14)',
        borderColor: 'rgba(52, 211, 153, 0.35)',
  },
        emailVerifiedBadgePending: {
          backgroundColor: 'rgba(245, 158, 11, 0.14)',
        borderColor: 'rgba(251, 191, 36, 0.35)',
  },
        emailVerifiedBadgeText: {
          fontSize: 10,
        fontWeight: '700',
  },
        emailVerifyPanel: {
          backgroundColor: 'rgba(245, 158, 11, 0.08)',
        borderWidth: 1,
        borderColor: 'rgba(251, 191, 36, 0.25)',
        borderRadius: 12,
        padding: 10,
        gap: 8,
  },
        emailVerifyHintText: {
          fontSize: 11.5,
        color: '#fde68a',
        lineHeight: 16,
  },
        emailOtpRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        emailOtpInput: {
          flex: 1,
          borderWidth: 1,
          borderRadius: 10,
          paddingHorizontal: 10,
          paddingVertical: 7,
          fontSize: 13.5,
          fontWeight: '800',
          letterSpacing: 3,
        },
        emailOtpBtn: {
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 9,
          alignItems: 'center',
          justifyContent: 'center',
        },
        emailOtpBtnText: {
          fontSize: 11.5,
          fontWeight: '800',
        },
        emailVerifyBtnsRow: {
          flexDirection: 'row',
        gap: 8,
  },
        emailVerifyPrimaryBtn: {
          flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        backgroundColor: '#34d399',
        borderRadius: 10,
        paddingVertical: 8,
        paddingHorizontal: 8,
  },
        emailVerifyPrimaryText: {
          fontSize: 11.5,
        fontWeight: '800',
        color: '#051910',
  },
        emailVerifySecondaryBtn: {
          flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        backgroundColor: 'rgba(56, 189, 248, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.35)',
        borderRadius: 10,
        paddingVertical: 8,
        paddingHorizontal: 10,
  },
        emailVerifySecondaryText: {
          fontSize: 11.5,
        fontWeight: '700',
        color: '#7dd3fc',
  },
        statsRow: {
          flexDirection: 'row', alignItems: 'center', width: '100%',
        backgroundColor: 'rgba(11, 18, 32, 0.72)', borderRadius: 16,
        paddingVertical: 12, paddingHorizontal: 10,
        borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.16)',
  },
        statBox: {flex: 1, alignItems: 'center' },
        statNumber: {fontSize: 17, fontWeight: '800', color: '#ffffff' },
        statLabel: {fontSize: 10, color: '#94a3b8', marginTop: 2 },
        statDivider: {width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.12)' },
        tabsContainer: {
          flexDirection: 'row',
        backgroundColor: 'rgba(15, 23, 42, 0.85)',
        borderRadius: 14, padding: 4, marginBottom: 18,
        borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.18)',
  },
        tabButton: {
          flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: 6, paddingVertical: 9, borderRadius: 10,
  },
        tabButtonText: {fontSize: 12, color: '#94a3b8', fontWeight: '600' },
        tabContent: {gap: 12 },
        sectionTitle: {fontSize: 15, fontWeight: '700', color: '#ffffff' },
        langCard: {
          backgroundColor: 'rgba(19, 28, 46, 0.82)', borderRadius: 18,
        padding: 16, borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.16)',
  },
        langRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
        langIconBadge: {
          width: 38, height: 38, borderRadius: 11,
        backgroundColor: 'rgba(56, 189, 248, 0.12)',
        borderWidth: 1, borderColor: 'rgba(56, 189, 248, 0.25)',
        alignItems: 'center', justifyContent: 'center',
  },
        langType: {fontSize: 11, color: '#94a3b8' },
        langValueRow: {flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3 },
        langCodePill: {
          backgroundColor: 'rgba(56, 189, 248, 0.14)',
        borderWidth: 1, borderColor: 'rgba(56, 189, 248, 0.28)',
        borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },
        langCodePillText: {
          fontSize: 10, fontWeight: '800', color: '#7dd3fc', letterSpacing: 0.6,
  },
        langName: {fontSize: 15, fontWeight: '700', color: '#ffffff' },
        langDivider: {height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 12 },
        settingsCard: {
          backgroundColor: 'rgba(19, 28, 46, 0.82)', borderRadius: 18,
        padding: 16, borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.16)',
  },
        settingsLabel: {fontSize: 14, fontWeight: '700', color: '#ffffff', marginBottom: 4 },
        settingsSub: {fontSize: 12, color: '#94a3b8', lineHeight: 17, marginBottom: 10 },
        themeCardHeader: {
          flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
  },
        resetThemeBtn: {
          paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 8,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.12)',
  },
        resetThemeText: {
          fontSize: 11,
        fontWeight: '700',
        color: '#cbd5e1',
  },
        pagePillsRow: {
          gap: 8,
        paddingBottom: 12,
  },
        pagePill: {
          paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 12,
        backgroundColor: 'rgba(15, 23, 42, 0.78)',
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.22)',
  },
        pagePillText: {
          fontSize: 12,
        fontWeight: '600',
        color: '#94a3b8',
  },
        themePresetsGrid: {
          flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
  },
        themePresetTile: {
          width: '48%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        padding: 10,
        borderRadius: 14,
        backgroundColor: 'rgba(15, 23, 42, 0.76)',
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.18)',
  },
        themeSwatch: {
          width: 28,
        height: 28,
        borderRadius: 9,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
  },
        themeSwatchDot: {
          width: 9,
        height: 9,
        borderRadius: 4.5,
  },
        themePresetName: {
          fontSize: 12,
        fontWeight: '700',
        color: '#f8fafc',
  },
        animTagText: {
          fontSize: 9,
        fontWeight: '900',
        letterSpacing: 0.6,
        marginTop: 1,
  },
        lockTagPill: {
          width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: 'rgba(245, 158, 11, 0.16)',
        borderWidth: 1,
        borderColor: 'rgba(251, 191, 36, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
  },
        proPrefRow: {
          flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 6,
  },
        proPrefTitle: {
          fontSize: 13,
        fontWeight: '700',
        color: '#ffffff',
  },
        proPrefSub: {
          fontSize: 11,
        color: '#94a3b8',
        marginTop: 1,
        lineHeight: 15,
  },
        proPrefDivider: {
          height: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        marginVertical: 6,
  },
        weeklyPreviewPill: {
          flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginTop: 8,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(167, 139, 250, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(167, 139, 250, 0.35)',
  },
        weeklyPreviewPillText: {
          fontSize: 12,
        fontWeight: '800',
        color: '#c4b5fd',
  },

        // Danger Zone Styles
        dangerZoneCard: {
          marginTop: 16,
        borderRadius: 20,
        padding: 16,
        backgroundColor: 'rgba(69, 10, 26, 0.42)',
        borderWidth: 1.5,
        borderColor: 'rgba(244, 63, 94, 0.45)',
        gap: 10,
  },
        dangerZoneHeader: {
          flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
  },
        dangerIconBadge: {
          width: 36,
        height: 36,
        borderRadius: 11,
        backgroundColor: 'rgba(244, 63, 94, 0.18)',
        borderWidth: 1,
        borderColor: 'rgba(244, 63, 94, 0.4)',
        alignItems: 'center',
        justifyContent: 'center',
  },
        dangerZoneTitle: {
          fontSize: 12,
        fontWeight: '900',
        color: '#fb7185',
        letterSpacing: 1,
  },
        dangerZoneSubtitle: {
          fontSize: 11,
        color: '#fda4af',
        marginTop: 1,
  },
        dangerZoneDesc: {
          fontSize: 12,
        color: '#fecdd3',
        lineHeight: 17.5,
        opacity: 0.9,
  },
        dangerDeleteBtn: {
          flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        borderRadius: 12,
        backgroundColor: 'rgba(225, 29, 72, 0.25)',
        borderWidth: 1,
        borderColor: '#f43f5e',
        marginTop: 2,
  },
        dangerDeleteBtnText: {
          color: '#ffe4e6',
        fontWeight: '800',
        fontSize: 13,
  },
        deleteSafeguardInput: {
          width: '100%',
        backgroundColor: 'rgba(15, 23, 42, 0.9)',
        borderWidth: 1.5,
        borderColor: 'rgba(244, 63, 94, 0.5)',
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        color: '#ffffff',
        fontSize: 14,
        fontWeight: '800',
        textAlign: 'center',
        letterSpacing: 1.5,
        marginBottom: 14,
  },

        ctaBtn: {
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#2563eb', paddingVertical: 11, borderRadius: 12, marginTop: 12,
  },
        ctaBtnText: {color: '#ffffff', fontWeight: '700', fontSize: 13 },
        modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
        avatarModalSheet: {
          backgroundColor: '#0f172a', borderTopLeftRadius: 26, borderTopRightRadius: 26,
        padding: 20, paddingBottom: 36, borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
  },
        avatarModalHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
        avatarModalTitle: {fontSize: 17, fontWeight: '700', color: '#ffffff' },
        galleryPickBtn: {
          flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(30, 41, 59, 0.85)',
        borderRadius: 16,
        padding: 14,
        gap: 12,
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.3)',
        marginBottom: 16,
  },
        galleryIconWrap: {
          width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: 'rgba(56, 189, 248, 0.15)',
        alignItems: 'center',
        justifyContent: 'center',
  },
        galleryPickTitle: {
          fontSize: 15,
        fontWeight: '700',
        color: '#ffffff',
  },
        galleryPickSub: {
          fontSize: 12,
        color: '#94a3b8',
        marginTop: 2,
  },
        modalDividerRow: {
          flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 14,
  },
        modalDividerLine: {
          flex: 1,
        height: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
        modalDividerText: {
          fontSize: 11,
        color: '#64748b',
        fontWeight: '700',
        letterSpacing: 0.5,
  },
        avatarPresetsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center', paddingVertical: 4 },
        avatarPresetItem: {
          width: 72, height: 72, borderRadius: 36,
        borderWidth: 2, borderColor: 'transparent', overflow: 'hidden',
        backgroundColor: '#1e293b',
  },
        avatarPresetItemActive: {borderColor: '#38bdf8' },
        avatarPresetImg: {width: '100%', height: '100%' },
});
