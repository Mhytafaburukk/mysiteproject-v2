// src/components/ListeningVoicePicker.js - Select Listening Voice (AI vs Consent-Approved Partner) + Approve/Revoke
import React, { useEffect, useState, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import VoicePicker from '../web/VoicePicker';
import {
  isPilotUser,
  normalizePilotHandle,
  getPilotPartnerDisplay,
  getActiveListeningVoice,
  subscribeListeningVoice,
  setListeningVoiceChoice,
  fetchVoiceConsentStatus,
  requestVoiceAccess,
  respondVoiceAccess,
  checkVoiceboxAvailable,
} from '../services/voiceConsent';

/**
 * Displays a compact voice-selector pill or settings row for Pro pilot users,
 * opening a modal to choose AI vs approved partner voices and approve/revoke access.
 */
export default function ListeningVoicePicker({ partnerUsername = '', variant = 'chip' }) {
  const { user, isPro } = useAuth();
  const { effectiveUiLang } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Profile');
  const isLight = Boolean(theme?.isLight);
  const isTr = effectiveUiLang === 'tr';

  const myUsername = user?.username || '';
  const visible = Boolean(isPro && isPilotUser(myUsername));
  const isDesktop = useIsDesktop(); // [web]

  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [voiceboxAvailable, setVoiceboxAvailable] = useState(null);
  const [activeVoice, setActiveVoice] = useState(getActiveListeningVoice);
  const [consentData, setConsentData] = useState({
    approvedVoices: [],
    incomingRequests: [],
    outgoingToPartner: { status: 'none' },
    incomingFromPartner: { status: 'none' },
  });

  const targetOwnerName = partnerUsername && isPilotUser(partnerUsername) && normalizePilotHandle(partnerUsername) !== normalizePilotHandle(myUsername)
    ? partnerUsername
    : getPilotPartnerDisplay(myUsername);

  const refreshStatus = useCallback(async () => {
    if (!visible) return;
    setLoading(true);
    try {
      const [snap, vb] = await Promise.all([
        fetchVoiceConsentStatus(myUsername, targetOwnerName),
        checkVoiceboxAvailable(true),
      ]);
      setVoiceboxAvailable(Boolean(vb?.available));
      if (snap?.ok) {
        setConsentData({
          approvedVoices: Array.isArray(snap.approvedVoices) ? snap.approvedVoices : [],
          incomingRequests: Array.isArray(snap.incomingRequests) ? snap.incomingRequests : [],
          outgoingToPartner: snap.outgoingToPartner || { status: 'none' },
          incomingFromPartner: snap.incomingFromPartner || { status: 'none' },
        });
      }
    } finally {
      setLoading(false);
    }
  }, [visible, myUsername, targetOwnerName]);

  useEffect(() => {
    const unsub = subscribeListeningVoice((next) => setActiveVoice(next));
    return unsub;
  }, []);

  useEffect(() => {
    if (visible) {
      refreshStatus();
    }
  }, [visible, refreshStatus]);

  if (!visible) return null;

  const isCloneActive = activeVoice?.mode === 'clone' && Boolean(activeVoice?.voiceOwnerKey);
  const currentVoiceLabel = isCloneActive
    ? activeVoice.voiceOwnerDisplay || activeVoice.voiceOwnerKey
    : isTr
    ? 'Yapay Zeka'
    : 'AI Voice';

  const pendingIncomingCount = (consentData.incomingRequests || []).filter((r) => r.status === 'pending').length;
  const approvedOutgoing = (consentData.approvedVoices || []).find(
    (v) => normalizePilotHandle(v.ownerKey) === normalizePilotHandle(targetOwnerName)
  );
  const outgoingStatus = consentData.outgoingToPartner?.status || (approvedOutgoing ? 'approved' : 'none');

  const handleSelectAi = async () => {
    await setListeningVoiceChoice(myUsername, { mode: 'ai' }, isPro);
    setModalOpen(false);
  };

  const handleSelectClone = async (voice) => {
    if (voiceboxAvailable === false) {
      Alert.alert(
        isTr ? 'Ses Klonu Not Available' : 'Voice Clone Not Available',
        isTr
          ? 'Mac terminalindeki Voicebox servisi şu an açık değil. Klonlanmış sesle dinleme için Mac terminalinde Voicebox ve tünel açık olmalıdır.'
          : 'Voicebox is currently offline in the Mac terminal, so cloned voice playback is Not Available.'
      );
      return;
    }
    await setListeningVoiceChoice(
      myUsername,
      {
        mode: 'clone',
        voiceOwnerKey: voice.ownerKey,
        voiceOwnerDisplay: voice.ownerDisplay || voice.ownerKey,
      },
      isPro
    );
    setModalOpen(false);
  };

  const handleRequestPartnerVoice = async () => {
    if (!targetOwnerName || busyKey) return;
    setBusyKey('request');
    try {
      const res = await requestVoiceAccess(myUsername, targetOwnerName);
      if (res?.ok) {
        await refreshStatus();
        Alert.alert(
          isTr ? 'İstek Gönderildi' : 'Request Sent',
          isTr
            ? `${targetOwnerName} kullanıcısına ses kullanım isteği gönderildi. Onayladığında dinlemelerde seçebilirsin.`
            : `Voice usage request sent to ${targetOwnerName}. Once approved, you can choose their voice.`
        );
      } else {
        Alert.alert(
          isTr ? 'İstek Gönderilemedi' : 'Request Failed',
          String(res?.detail || (isTr ? 'Sunucuya ulaşılamadı.' : 'Could not reach server.'))
        );
      }
    } finally {
      setBusyKey('');
    }
  };

  const handleRespond = async (requesterKey, requesterDisplay, decision) => {
    const k = `${requesterKey}_${decision}`;
    setBusyKey(k);
    try {
      const res = await respondVoiceAccess(myUsername, requesterKey, decision);
      if (res?.ok) {
        await refreshStatus();
        if (decision === 'revoke') {
          Alert.alert(
            isTr ? 'Erişim Durduruldu' : 'Access Revoked',
            isTr
              ? `${requesterDisplay || requesterKey} artık senin sesinle dinleme yapamayacak.`
              : `${requesterDisplay || requesterKey} can no longer use your voice.`
          );
        }
      }
    } finally {
      setBusyKey('');
    }
  };

  if (isDesktop) {
    return (
      <VoicePicker
        {...{ variant, activeVoice, isCloneActive, consentData, voiceboxAvailable, loading, busyKey, targetOwnerName, approvedOutgoing, outgoingStatus }}
        label={currentVoiceLabel} pending={pendingIncomingCount} open={modalOpen} onClose={() => setModalOpen(false)}
        onOpen={() => { setModalOpen(true); refreshStatus(); }} onAi={handleSelectAi} onClone={handleSelectClone}
        isActive={(v) => isCloneActive && normalizePilotHandle(activeVoice.voiceOwnerKey) === normalizePilotHandle(v.ownerKey)}
        onRequest={handleRequestPartnerVoice} onRespond={handleRespond}
      />
    );
  }

  return (
    <>
      {variant === 'row' ? (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            setModalOpen(true);
            refreshStatus();
          }}
          style={[styles.prefRow, { borderTopColor: theme.borderTint || theme.border }]}
        >
          <View style={[styles.rowIconWrap, { backgroundColor: isCloneActive ? 'rgba(139, 92, 246, 0.16)' : theme.accentSoft }]}>
            <Ionicons
              name={isCloneActive ? 'mic-circle' : 'headset-outline'}
              size={18}
              color={isCloneActive ? '#a78bfa' : theme.accentStrong}
            />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.rowTitle, isLight && { color: '#0f172a' }]}>
                {isTr ? 'Dinleme Sesi & İzinler' : 'Listening Voice & Access'}
              </Text>
              {pendingIncomingCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{pendingIncomingCount}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.rowSub, isLight && { color: '#475569' }]} numberOfLines={1}>
              {isTr ? `Aktif ses: ${currentVoiceLabel}` : `Active voice: ${currentVoiceLabel}`}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => {
            setModalOpen(true);
            refreshStatus();
          }}
          style={[
            styles.chipBtn,
            isCloneActive
              ? styles.chipBtnClone
              : { backgroundColor: theme.surfaceVariant, borderColor: theme.borderStrong || theme.border },
          ]}
        >
          <Ionicons
            name={isCloneActive ? 'mic' : 'headset-outline'}
            size={13}
            color={isCloneActive ? '#ddd6fe' : theme.accentStrong}
          />
          <Text
            style={[
              styles.chipText,
              { color: isCloneActive ? '#ede9fe' : (isLight ? '#0f172a' : '#e2e8f0') },
            ]}
            numberOfLines={1}
          >
            {isTr ? `Ses: ${currentVoiceLabel}` : `Voice: ${currentVoiceLabel}`}
          </Text>
          {pendingIncomingCount > 0 && (
            <View style={styles.chipDot} />
          )}
          <Ionicons
            name="chevron-down"
            size={12}
            color={isCloneActive ? '#c4b5fd' : theme.textSecondary}
          />
        </TouchableOpacity>
      )}

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={() => setModalOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.modalCard, isLight && { backgroundColor: '#ffffff', borderColor: '#cbd5e1' }]}
            onPress={() => {}}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, isLight && { color: '#0f172a' }]}>
                  {isTr ? 'Ses Seçiniz' : 'Select Listening Voice'}
                </Text>
                <Text style={[styles.modalSub, isLight && { color: '#64748b' }]}>
                  {isTr
                    ? 'Çeviri ve dinleme içeriklerini hangi sesle duymak istediğini seç.'
                    : 'Choose which voice reads translations and listening items.'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={18} color={isLight ? '#475569' : '#94a3b8'} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 370 }} contentContainerStyle={{ gap: 10 }}>
              {/* 1. Standard AI Voice */}
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={handleSelectAi}
                style={[
                  styles.voiceOption,
                  !isCloneActive && styles.voiceOptionSelectedAi,
                  isLight && !isCloneActive && { backgroundColor: '#ecfdf5' },
                  isLight && isCloneActive && { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' },
                ]}
              >
                <View style={styles.optionIconAi}>
                  <Ionicons name="sparkles" size={16} color="#34d399" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionTitle, isLight && { color: '#0f172a' }]}>
                    {isTr ? 'Yapay Zeka Sesi' : 'AI Voice'}
                  </Text>
                  <Text style={[styles.optionSub, isLight && { color: '#64748b' }]}>
                    {isTr ? 'Standart akıcı İngilizce / Türkçe okuma' : 'Default clear neural AI speech'}
                  </Text>
                </View>
                <Ionicons
                  name={!isCloneActive ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={!isCloneActive ? '#10b981' : '#64748b'}
                />
              </TouchableOpacity>

              {/* 2. Consent-Approved Cloned Voices */}
              {(consentData.approvedVoices || []).map((v) => {
                const selected = isCloneActive && normalizePilotHandle(activeVoice.voiceOwnerKey) === normalizePilotHandle(v.ownerKey);
                return (
                  <TouchableOpacity
                    key={v.ownerKey}
                    activeOpacity={0.82}
                    onPress={() => handleSelectClone(v)}
                    style={[
                      styles.voiceOption,
                      selected && styles.voiceOptionSelectedClone,
                      isLight && !selected && { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' },
                    ]}
                  >
                    <View style={styles.optionIconClone}>
                      <Ionicons name="mic" size={16} color="#c4b5fd" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionTitle, isLight && { color: '#0f172a' }]}>
                        {v.ownerDisplay || v.ownerKey} {isTr ? 'Sesi' : 'Voice'}
                        {voiceboxAvailable === false ? ' • Not Available' : ''}
                      </Text>
                      <Text style={[styles.optionSub, isLight && { color: '#64748b' }]}>
                        {voiceboxAvailable === false
                          ? (isTr ? 'Mac terminali kapalı — şu an Not Available' : 'Mac terminal offline — currently Not Available')
                          : (isTr ? 'İzinli özel klonlanmış ses' : 'Approved personal cloned voice')}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={selected ? '#a78bfa' : '#64748b'}
                    />
                  </TouchableOpacity>
                );
              })}

              {/* 3. Request Access from Partner if not yet approved */}
              {Boolean(targetOwnerName) && !approvedOutgoing && (
                <View style={[styles.requestBox, isLight && { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionTitle, isLight && { color: '#0f172a' }]}>
                      {isTr ? `${targetOwnerName} Sesi` : `${targetOwnerName}'s Voice`}
                    </Text>
                    <Text style={[styles.optionSub, isLight && { color: '#64748b' }]}>
                      {outgoingStatus === 'pending'
                        ? (isTr ? 'İzin isteği gönderildi, onay bekleniyor' : 'Request pending approval')
                        : outgoingStatus === 'revoked'
                        ? (isTr ? 'Erişim durduruldu. Tekrar izin isteyebilirsin.' : 'Access revoked. You can request again.')
                        : (isTr ? 'Dinlemelerde bu sesi kullanmak için izin iste.' : 'Request permission to listen in this voice.')}
                    </Text>
                  </View>
                  <TouchableOpacity
                    disabled={outgoingStatus === 'pending' || busyKey === 'request'}
                    onPress={handleRequestPartnerVoice}
                    style={[
                      styles.actionBtn,
                      outgoingStatus === 'pending' ? styles.actionBtnDisabled : styles.actionBtnPrimary,
                    ]}
                  >
                    {busyKey === 'request' ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Text style={styles.actionBtnText}>
                        {outgoingStatus === 'pending'
                          ? (isTr ? 'Bekleniyor' : 'Pending')
                          : (isTr ? 'İzin İste' : 'Request')}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* 4. Incoming Requests / Active Grants to Owner's Voice */}
              {(consentData.incomingRequests || []).length > 0 && (
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionLabel, isLight && { color: '#475569' }]}>
                    {isTr ? 'SENİN SESİNİ KULLANMA İZİNLERİ' : 'YOUR VOICE ACCESS PERMISSIONS'}
                  </Text>
                  {consentData.incomingRequests.map((reqItem) => {
                    const isApproved = reqItem.status === 'approved';
                    return (
                      <View
                        key={reqItem.requesterKey}
                        style={[styles.grantCard, isLight && { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.optionTitle, isLight && { color: '#0f172a' }]}>
                            {reqItem.requesterDisplay || reqItem.requesterKey}
                          </Text>
                          <Text style={[styles.optionSub, isLight && { color: '#64748b' }]}>
                            {isApproved
                              ? (isTr ? 'Şu an senin sesinle dinleyebiliyor' : 'Currently allowed to use your voice')
                              : (isTr ? 'Sesini dinlemelerde kullanmak istiyor' : 'Wants to listen using your voice')}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          {!isApproved && (
                            <TouchableOpacity
                              disabled={Boolean(busyKey)}
                              onPress={() => handleRespond(reqItem.requesterKey, reqItem.requesterDisplay, 'approve')}
                              style={[styles.actionBtn, styles.actionBtnApprove]}
                            >
                              <Text style={styles.actionBtnText}>{isTr ? 'Kabul Et' : 'Approve'}</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            disabled={Boolean(busyKey)}
                            onPress={() => handleRespond(reqItem.requesterKey, reqItem.requesterDisplay, 'revoke')}
                            style={[styles.actionBtn, styles.actionBtnRevoke]}
                          >
                            <Text style={styles.actionBtnText}>
                              {isApproved ? (isTr ? 'Durdur' : 'Revoke') : (isTr ? 'Reddet' : 'Deny')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {loading && (
                <View style={{ alignItems: 'center', paddingVertical: 6 }}>
                  <ActivityIndicator size="small" color="#a78bfa" />
                </View>
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  chipBtnClone: {
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    borderColor: 'rgba(167, 139, 250, 0.5)',
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#f59e0b',
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    marginTop: 6,
    borderTopWidth: 1,
  },
  rowIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    color: '#f8fafc',
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowSub: {
    color: '#94a3b8',
    fontSize: 11.5,
    marginTop: 1,
  },
  badge: {
    backgroundColor: '#ef4444',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.65)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  modalTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '800',
  },
  modalSub: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  closeBtn: {
    padding: 4,
  },
  voiceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  voiceOptionSelectedAi: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
  },
  voiceOptionSelectedClone: {
    borderColor: '#a78bfa',
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
  },
  optionIconAi: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
  },
  optionIconClone: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
  },
  optionTitle: {
    color: '#f8fafc',
    fontSize: 13.5,
    fontWeight: '700',
  },
  optionSub: {
    color: '#94a3b8',
    fontSize: 11.5,
    marginTop: 1,
  },
  requestBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.5)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.18)',
  },
  sectionBlock: {
    marginTop: 4,
    gap: 8,
  },
  sectionLabel: {
    color: '#94a3b8',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  grantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  actionBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnPrimary: {
    backgroundColor: '#7c3aed',
  },
  actionBtnDisabled: {
    backgroundColor: 'rgba(100, 116, 139, 0.45)',
  },
  actionBtnApprove: {
    backgroundColor: '#059669',
  },
  actionBtnRevoke: {
    backgroundColor: '#e11d48',
  },
  actionBtnText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '800',
  },
});
