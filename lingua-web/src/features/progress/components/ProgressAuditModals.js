// src/features/progress/components/ProgressAuditModals.js - Extracted 4-Skill Breakdown & CEFR Audit Modals
import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';

export default function ProgressAuditModals({
  selectedSkillDetail,
  onCloseSkillDetail,
  levelAuditModal,
  onCloseLevelAudit,
  telemetry,
  knownWords,
  profile,
  placementState,
  isTr,
  t,
  navigate,
}) {
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Progress');
  const isLightTheme = Boolean(theme?.isLight);

  return (
    <>
      {/* ── MODAL 5: CLICKABLE 4-SKILL EVALUATION BREAKDOWN ── */}
      <Modal
        visible={Boolean(selectedSkillDetail)}
        transparent
        animationType="slide"
        onRequestClose={onCloseSkillDetail}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, maxHeight: '85%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Ionicons
                  name={selectedSkillDetail?.icon || 'analytics-outline'}
                  size={20}
                  color={selectedSkillDetail?.color || theme.infoStrong}
                />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {selectedSkillDetail?.title || (isTr ? 'Beceri Analizi' : 'Skill Evaluation')}
                </Text>
              </View>
              <TouchableOpacity onPress={onCloseSkillDetail}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 18 }}>
              {selectedSkillDetail && (() => {
                const sKey = selectedSkillDetail.key || 'pronunciation';
                const isVocab = sKey === 'vocab' || String(selectedSkillDetail.title || '').includes('Vocabulary');
                const isSpeaking = sKey === 'speaking' || String(selectedSkillDetail.title || '').includes('Speaking');
                const isGrammar = sKey === 'grammar' || String(selectedSkillDetail.title || '').includes('Grammar');

                const speakingSessions = (telemetry.reportArchive || []).filter((r) => r.activityType === 'scenario' || r.activityType === 'freetalk');
                const criteriaText = isVocab
                  ? (isTr
                      ? `Bilinen kelimelerin (${knownWords} kelime), Test doğruluğun ve Boşluk Doldurma hata oranın (${(telemetry.gapFillMistakes || []).length} boşluk hatası, ${(telemetry.quizMistakes || []).length} test hatası) üzerinden hesaplanır.`
                      : `Calculated from your mastered vocabulary (${knownWords} known words), Quiz accuracy, and AI Gap-Fill error rate (${(telemetry.gapFillMistakes || []).length} logged mistakes, ${(telemetry.quizMistakes || []).length} quiz misses).`)
                  : isSpeaking
                    ? (isTr
                        ? `Canlı sesli senaryo ve Serbest Konuşma oturumların (${speakingSessions.length} oturum), tur başına ortalama kelime sayın ve tamamlanan görevlerin üzerinden hesaplanır.`
                        : `Calculated from your live voice scenarios & Free Talk sessions (${speakingSessions.length} sessions), average words spoken per turn, dialogue depth, and completed scenario objectives.`)
                    : isGrammar
                      ? (isTr
                          ? `Konuşmalarda tespit edilen gramer düzeltmeleri (${(telemetry.scenarioMistakes || []).length} kayıt), boşluk doldurma doğruluğu ve AI Mentor sohbetlerin (${telemetry.mentorMessagesCount || 0} mesaj) üzerinden hesaplanır.`
                          : `Calculated from real-time grammar corrections detected in speaking sessions (${(telemetry.scenarioMistakes || []).length} logged corrections), gap-fill precision, and active AI Mentor practice (${telemetry.mentorMessagesCount || 0} messages).`)
                      : (isTr
                          ? `${speakingSessions.length} konuşma oturumundaki Whisper ses netliği puanların, cümle akışın ve telaffuz tutarlılığın üzerinden hesaplanır.`
                          : `Calculated from Whisper voice clarity scores, sentence fluency consistency, and spoken phrasing accuracy across ${speakingSessions.length} speaking sessions.`);

                const strengthsList = isVocab
                  ? [
                      isTr ? `Aktif sözlüğünde ${knownWords} öğrenilmiş kelime` : `${knownWords} mastered/known words in your active lexicon`,
                      isTr ? `${profile.cefr} → ${profile.nextCefr} hedef kelimelerine uyarlandı` : `Adapted to ${profile.cefr} → ${profile.nextCefr} target vocabulary`,
                    ]
                  : isSpeaking
                    ? [
                        isTr ? `${speakingSessions.length} tamamlanmış sesli senaryo / Serbest Sohbet` : `${speakingSessions.length} completed voice roleplay / Free Talk sessions`,
                        isTr ? `${profile.cefr} seviyesinde düzenli konuşma akışı` : `Consistent turn-taking flow at ${profile.cefr} level`,
                      ]
                    : isGrammar
                      ? [
                          isTr ? `${telemetry.mentorMessagesCount || 0} aktif AI Mentor koçluk yazışması` : `${telemetry.mentorMessagesCount || 0} active AI Mentor coaching exchanges`,
                          isTr ? 'Konuşma ve boşluk doldurmada canlı hata takibi' : 'Live error-tracking across speaking & gap-fill',
                        ]
                      : [
                          isTr ? `${speakingSessions.length} sesli oturumda telaffuz netliği ölçümü` : `Measured clarity across ${speakingSessions.length} voice sessions`,
                          isTr ? `${profile.cefr} seviyesine uyumlu vurgu ve ritim` : `Pronunciation & natural rhythm aligned with ${profile.cefr}`,
                        ];

                const weakItems = isVocab
                  ? [...(telemetry.quizMistakes || []), ...(telemetry.gapFillMistakes || [])].slice(0, 6).map((m) => `${m.word}: ${isTr ? 'Doğrusu' : 'Correct'} "${m.correctAnswer || m.meaning || m.word}"`)
                  : isGrammar
                    ? (telemetry.scenarioMistakes || []).slice(0, 6).map((m) => `"${m.original}" → "${m.corrected}"${m.explanation ? ` (${m.explanation})` : ''}`)
                    : isSpeaking
                      ? speakingSessions.filter((r) => (r.fluencyScore || 100) < 75).slice(0, 4).map((r) => `${r.scenarioTitle}: ${t('fluencyShort')} ${r.fluencyScore}%`)
                      : (telemetry.scenarioMistakes || []).slice(0, 4).map((m) => m.explanation || `${isTr ? 'Öneri' : 'Upgrade'}: "${m.corrected || m.original}"`);

                const targetScreen = isVocab ? 'WordQuiz' : isGrammar ? 'Mentor' : 'VideoCall';
                const targetLabel = isVocab
                  ? (isTr ? 'Kelime & Boşluk Doldurma Pratiği Yap' : 'Practice Vocabulary & Gap-Fill')
                  : isGrammar
                    ? (isTr ? 'AI Mentor ile Gramer Çalış' : 'Practice Grammar with AI Mentor')
                    : (isTr ? 'Canlı Konuşmada Geliştir' : 'Improve in Live Speaking');

                return (
                  <View style={{ gap: 12 }}>
                    <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: selectedSkillDetail.color }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text
                          style={{
                            fontSize: 18,
                            fontWeight: '900',
                            color: selectedSkillDetail.score >= 70 ? theme.successStrong : theme.warningStrong,
                          }}
                        >
                          {selectedSkillDetail.score >= 70 ? t('readyStatus') : t('needsBoostStatus')}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: theme.textSecondary }}>
                          {profile.cefr} → {profile.nextCefr} {isTr ? 'HEDEFİ' : 'BENCHMARK'}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 12.5, color: theme.textSecondary, marginTop: 6, lineHeight: 18 }}>
                        <Text style={{ fontWeight: '800', color: theme.textPrimary }}>
                          {isTr ? 'Nasıl hesaplanır: ' : 'How it is evaluated: '}
                        </Text>
                        {criteriaText}
                      </Text>
                    </View>

                    <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.success }]}>
                      <Text style={{ fontSize: 11.5, fontWeight: '900', color: theme.successStrong, marginBottom: 6 }}>
                        {isTr ? 'GÜÇLÜ YÖNLER VE KANITLAR' : 'STRENGTHS & EVIDENCE'}
                      </Text>
                      {strengthsList.map((st, idx) => (
                        <Text key={`sk_st_${idx}`} style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 18, marginBottom: 3 }}>
                          • {st}
                        </Text>
                      ))}
                    </View>

                    <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.warning }]}>
                      <Text style={{ fontSize: 11.5, fontWeight: '900', color: theme.warningStrong, marginBottom: 6 }}>
                        {isTr ? 'GELİŞİM ALANLARI VE KAYITLI HATALAR' : 'AREAS TO IMPROVE & LOGGED GAPS'}
                      </Text>
                      {weakItems.length > 0 ? (
                        weakItems.map((item, idx) => (
                          <Text key={`wk_${idx}`} style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 18, marginBottom: 4 }}>
                            • {item}
                          </Text>
                        ))
                      ) : (
                        <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
                          {isTr
                            ? `Bu kategoride henüz belirgin hata kaydedilmedi. Eksiklerini görmek için biraz daha ${isVocab ? 'test ve boşluk doldurma' : 'sesli pratik'} tamamla.`
                            : `No specific mistakes logged in this category yet. Complete more ${isVocab ? 'quizzes & gap-fills' : 'speaking sessions'} to surface targeted weaknesses here.`}
                        </Text>
                      )}
                    </View>

                    <TouchableOpacity
                      onPress={() => {
                        onCloseSkillDetail();
                        navigate(targetScreen);
                      }}
                      activeOpacity={0.88}
                      style={{
                        backgroundColor: theme.accent,
                        borderRadius: 14,
                        paddingVertical: 13,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 13.5, fontWeight: '900', color: theme.onAccent }}>
                        {targetLabel}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── MODAL 6: CEFR LEVEL & SCORE CHANGE AUDIT MODAL ── */}
      <Modal
        visible={levelAuditModal}
        transparent
        animationType="slide"
        onRequestClose={onCloseLevelAudit}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, maxHeight: '86%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Ionicons name="shield-checkmark" size={20} color={theme.successStrong} />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {t('levelAuditTitle')}
                </Text>
              </View>
              <TouchableOpacity onPress={onCloseLevelAudit}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 18 }}>
              <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.success }]}>
                <Text style={{ fontSize: 13.5, fontWeight: '900', color: theme.successStrong, marginBottom: 4 }}>
                  {isTr ? 'Mevcut Seviye:' : 'Current Level:'} {profile.cefrApproxLabel || `Yaklaşık ${profile.cefr}`} ({isTr ? 'Genel Puan:' : 'Composite Score:'} {profile.composite}/100)
                </Text>
                <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 18 }}>
                  {isTr
                    ? `CEFR seviyen son oturumların hareketli ortalaması, bilinen kelimelerin (${knownWords} kelime), Seviye Sınavı tabanın (${placementState?.cefr || 'Henüz çözülmedi'}) ve canlı performans katkın (${profile.performanceAdjustment >= 0 ? `+${profile.performanceAdjustment}` : profile.performanceAdjustment}) ile hesaplanır.`
                    : `Your CEFR tier is calculated from a moving average of recent sessions, known vocabulary (${knownWords} words), Placement Test baseline (${placementState?.cefr || 'Not taken'}), and live performance adjustment (${profile.performanceAdjustment >= 0 ? `+${profile.performanceAdjustment}` : profile.performanceAdjustment}).`}
                </Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 6 }}>
                  {isTr ? 'Seviye Eşikleri:' : 'Tier Thresholds:'} A1 (0–35) • A2 (36–53) • B1 (54–71) • B2 (72–86) • C1 (87–100)
                </Text>
              </View>

              <Text style={{ fontSize: 13, fontWeight: '900', color: theme.textPrimary }}>
                {t('scoreHistoryTitle')}
              </Text>
              {(telemetry.scoreHistory || []).length === 0 ? (
                <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                  <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
                    {isTr
                      ? 'Henüz puan değişimi kaydedilmedi. Senaryo, Serbest Sohbet, Mentor veya Test tamamladıkça puan artış ve azalışların nedeni burada görünecek.'
                      : 'No score changes logged yet. Every time your score increases or decreases after a Scenario, Free Talk, Mentor chat, or Quiz, the exact reason and points will appear here.'}
                  </Text>
                </View>
              ) : (
                (telemetry.scoreHistory || []).slice(0, 20).map((ev) => {
                  const isPos = ev.delta >= 0;
                  return (
                    <View
                      key={ev.id}
                      style={[
                        styles.drillExplainBox,
                        {
                          backgroundColor: theme.surfaceVariant,
                          borderColor: isPos ? theme.success : theme.danger,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.textPrimary }}>
                          {ev.reason}
                        </Text>
                        <Text style={{ fontSize: 10.5, color: theme.textSecondary, marginTop: 2 }}>
                          {ev.source} • {ev.at ? new Date(ev.at).toLocaleDateString(isTr ? 'tr-TR' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                        </Text>
                      </View>
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 8,
                          backgroundColor: isPos ? theme.successSoft : theme.dangerSoft,
                        }}
                      >
                        <Text style={{ fontSize: 12.5, fontWeight: '900', color: isPos ? theme.successStrong : theme.dangerStrong }}>
                          {isPos ? `+${ev.delta}` : ev.delta}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 18,
    borderTopWidth: 1,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  drillExplainBox: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
  },
});
