// Lingua Pro: comparison, plans and subscription. [web] Payment runs in Paddle's window; see hooks/useBilling.js.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useNav } from '../context/NavigationContext';
import LanguageToggle from '../components/LanguageToggle';
import LinguaMascot from '../components/LinguaMascot';
import PracticeAccessModal from '../components/PracticeAccessModal';
import { LEGAL, proFeatures } from '../data/proFeatures';
import useBilling from '../hooks/useBilling';
import { useIsDesktop } from '../hooks/useWebLayout';
import Storage from '../services/storage';
import TelemetryService from '../services/telemetryService';
import ProPage from '../web/pages/ProPage';

export default function ProScreen() {
  const isDesktop = useIsDesktop();
  const { user, isPro } = useAuth();
  const { theme: rawTheme, getPageTheme } = useTheme();
  const theme = getPageTheme ? getPageTheme('Pro') : rawTheme;
  const { t } = useLanguage();
  const { goBack, screenParams } = useNav();
  const insets = useSafeAreaInsets();
  const billing = useBilling();
  const [keyOpen, setKeyOpen] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [plan, setPlan] = useState('year');
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    TelemetryService.trackEvent(TelemetryService.EVENTS.PAYWALL_VIEW, { isPro: Boolean(isPro) }).catch(() => {});
    Storage.getUserGroqApiKey(user?.username).then((k) => setHasKey(Boolean(k))).catch(() => {});
  }, []);

  const keyWindow = <PracticeAccessModal visible={keyOpen} initialShowKey theme={theme} t={t} onClose={() => setKeyOpen(false)} onVerified={() => setHasKey(true)} />;
  if (isDesktop) return <><ProPage billing={billing} placement={screenParams?.placementResult} hasKey={hasKey} onKey={() => setKeyOpen(true)} onBack={goBack} />{keyWindow}</>;

  const { L, offer, busy, notice } = billing;
  const ink = { color: theme.textPrimary };
  const soft = { color: theme.textSecondary };
  const card = [styles.card, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint }];
  const Action = ({ label, onPress, main, working }) => (
    <TouchableOpacity accessibilityRole="button" disabled={Boolean(busy)} onPress={onPress} activeOpacity={0.85} style={[styles.btn, main ? { backgroundColor: theme.accent } : { borderWidth: 1, borderColor: theme.borderStrong }, busy && { opacity: 0.6 }]}>
      {working ? <ActivityIndicator size="small" color={main ? theme.onAccent || '#0f172a' : theme.textPrimary} /> : <Text style={[styles.btnText, { color: main ? theme.onAccent || '#0f172a' : theme.textPrimary }]}>{label}</Text>}
    </TouchableOpacity>
  );
  const shown = offer.plans?.find((p) => p.id === plan);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg?.[0] || '#0b1230', paddingBottom: insets.bottom }]}>
      <View style={[styles.top, { paddingTop: Math.max(insets.top, 20) + 10 }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={L('Geri', 'Back')} onPress={goBack} style={[styles.back, { backgroundColor: theme.surfaceTint2 }]}><Ionicons name="arrow-back" size={20} color={theme.textPrimary} /></TouchableOpacity>
        <Text style={[styles.title, ink]}>Lingua Pro</Text>
        <LanguageToggle accentColor={theme.accent} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}><LinguaMascot variant="celebrate" entrance="float" size={104} /><Text style={[styles.lead, ink]}>{L('Daha çok konuş, daha net ilerle', 'Speak more and see your progress')}</Text></View>

        <View style={card}>
          {isPro || billing.subscribed ? (
            <>
              <Text style={[styles.h2, ink]}>{L('Pro aboneliği', 'Pro subscription')}{billing.plan ? ` · ${billing.plan}` : ''}</Text>
              <Text style={[styles.text, soft]}>{billing.state}</Text>
              {billing.subscribed && <Action label={L('Kart ve faturalar', 'Card and invoices')} onPress={billing.portal} working={busy === 'portal'} />}
              {billing.subscribed && (billing.ending ? <Action main label={L('Aboneliğe devam et', 'Keep subscription')} onPress={billing.keep} working={busy === 'keep'} />
                : asking ? (
                  <>
                    <Text style={[styles.text, ink]}>{L('Emin misin? Pro, ödediğin dönemin sonuna kadar açık kalır.', 'Are you sure? Pro stays on until the end of the paid period.')}</Text>
                    <Action label={L('Evet, iptal et', 'Yes, cancel')} onPress={() => { setAsking(false); billing.cancel(); }} />
                    <Action main label={L('Vazgeç', 'Go back')} onPress={() => setAsking(false)} />
                  </>
                ) : <Action label={L('Aboneliği iptal et', 'Cancel subscription')} onPress={() => setAsking(true)} working={busy === 'cancel'} />)}
            </>
          ) : offer.state === 'loading' ? <Text style={[styles.text, soft]}>{L('Fiyatlar yükleniyor. İlk açılış bir dakika sürebilir.', 'Loading prices. The first time can take a minute.')}</Text>
            : offer.state === 'failed' ? <><Text style={[styles.text, ink]}>{L('Fiyatlar yüklenemedi.', 'Prices could not be loaded.')}</Text><Action label={L('Tekrar dene', 'Try again')} onPress={billing.load} /></>
              : offer.state === 'soon' ? <><Text style={[styles.h2, ink]}>{L('Yakında', 'Coming soon')}</Text><Text style={[styles.text, soft]}>{L('Pro satışı henüz açılmadı.', 'Pro is not on sale yet.')}</Text></>
                : (
                  <>
                    {offer.plans.map((p) => (
                      <TouchableOpacity key={p.id} accessibilityRole="radio" accessibilityState={{ checked: plan === p.id }} onPress={() => setPlan(p.id)} style={[styles.plan, { borderColor: plan === p.id ? theme.accent : theme.borderStrong }]}>
                        <Ionicons name={plan === p.id ? 'radio-button-on' : 'radio-button-off'} size={18} color={plan === p.id ? theme.accent : theme.textSecondary} />
                        <View style={{ flex: 1 }}><Text style={[styles.b, ink]}>{p.id === 'year' ? L('Yıllık', 'Yearly') : L('Aylık', 'Monthly')}</Text>{p.id === 'year' && billing.saving > 0 && <Text style={[styles.small, soft]}>{L(`Aylığa göre %${billing.saving} daha ucuz`, `${billing.saving}% less than monthly`)}</Text>}</View>
                        <Text style={[styles.b, ink]}>{p.total}{p.id === 'year' ? L(' / yıl', ' / year') : L(' / ay', ' / month')}</Text>
                      </TouchableOpacity>
                    ))}
                    <Action main label={L('Pro’ya geç', 'Get Pro')} onPress={() => billing.buy(plan)} working={Boolean(busy)} />
                    <Text style={[styles.small, soft]}>{L(`${shown?.total} ${plan === 'year' ? 'her yıl' : 'her ay'} otomatik yenilenir, istediğin zaman iptal edebilirsin. Ödemeyi Paddle alır; kart bilgin Lingua’ya ulaşmaz.`, `Renews at ${shown?.total} every ${plan}; cancel any time. Paddle takes the payment; Lingua never sees your card.`)}</Text>
                    {offer.test && <Text style={[styles.small, { color: theme.warningStrong }]}>{L('Test modu: gerçek para çekilmez.', 'Test mode: no real money is charged.')}</Text>}
                  </>
                )}
          {busy === 'confirm' && <Text style={[styles.text, ink]}>{L('Ödemen alındı, onay bekleniyor.', 'Payment received, waiting for confirmation.')}</Text>}
          {notice && <Text accessibilityRole="alert" style={[styles.text, { color: notice.ok ? theme.successStrong : theme.dangerStrong || '#fb7185' }]}>{notice.text}</Text>}
        </View>

        {proFeatures(L, offer.proDaily).map(([group, rows]) => (
          <View key={group} style={card}>
            <Text style={[styles.h2, ink]}>{group}</Text>
            {rows.map(([name, text, free, pro]) => (
              <View key={name} style={[styles.row, { borderTopColor: theme.borderTint }]}>
                <Text style={[styles.b, ink]}>{name}</Text><Text style={[styles.small, soft]}>{text}</Text>
                <Text style={[styles.small, soft]}>{L('Ücretsiz', 'Free')}: {free || L('Yok', 'No')}</Text>
                <Text style={[styles.small, styles.b, { color: theme.accentStrong }]}>Pro: {pro}</Text>
              </View>
            ))}
          </View>
        ))}
        {!isPro && <Action label={hasKey ? L('API anahtarını değiştir', 'Change API key') : L('Pro almadan kendi ücretsiz API anahtarınla devam et', 'Continue without Pro, with your own free API key')} onPress={() => setKeyOpen(true)} />}
        <View style={styles.links}>{[[LEGAL.terms, L('Kullanım şartları', 'Terms of use')], [LEGAL.privacy, L('Gizlilik', 'Privacy')], [LEGAL.refund, L('İade', 'Refunds')]].map(([url, name]) => <Text key={url} accessibilityRole="link" onPress={() => Linking.openURL(url)} style={[styles.small, soft, { textDecorationLine: 'underline' }]}>{name}</Text>)}</View>
      </ScrollView>
      {keyWindow}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10 },
  back: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 18, fontWeight: '800' },
  scroll: { paddingHorizontal: 16, paddingBottom: 24, gap: 14 },
  hero: { alignItems: 'center', gap: 8 },
  lead: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  h2: { fontSize: 17, fontWeight: '800' },
  text: { fontSize: 14.5, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 19 },
  b: { fontSize: 14.5, fontWeight: '700' },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderWidth: 1.5, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 8 },
  btn: { minHeight: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  btnText: { fontSize: 14.5, fontWeight: '700', textAlign: 'center' },
  row: { borderTopWidth: 1, paddingTop: 10, gap: 2 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 18, paddingTop: 4 },
});
