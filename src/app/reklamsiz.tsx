import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button } from '../components/ui';
import { track } from '../lib/track';
import { MANAGE_URL, restore, subscribe, TERMS_URL, usePremium, type PlanId } from '../lib/premium';
import { useApp } from '../lib/store';

const PERKS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'ban-outline', text: 'Akışta, haberlerde ve alt çubukta reklam yok' },
  { icon: 'flash-outline', text: 'Tam ekran geçiş reklamı yok' },
  { icon: 'heart-outline', text: 'Ordu’nun yerel haberciliğine katkı' },
];

export default function AdFreeScreen() {
  React.useEffect(() => track.paywallView(), []);
  const { colors } = useApp();
  const p = usePremium();
  const until = p.active ? new Date(p.until) : null;
  const [plan, setPlan] = React.useState<PlanId>('yillik');
  const monthly = p.plans.find((x) => x.id === 'aylik');
  const yearly = p.plans.find((x) => x.id === 'yillik');
  const chosen = p.plans.find((x) => x.id === plan) ?? p.plans[0];
  const saving = monthly && yearly && monthly.amount > 0 ? Math.round((1 - yearly.amount / (monthly.amount * 12)) * 100) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Reklamsız Ordu Haber" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48 }}>
        <View style={[styles.hero, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name={p.active ? 'checkmark-circle' : 'sparkles-outline'} size={44} color={colors.accent} />
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
            {p.active ? 'Reklamsız okuyorsun' : 'Reklamsız oku'}
          </Text>
          <Text style={{ color: colors.textSoft, fontSize: 15, textAlign: 'center' }}>
            {p.team && !(p.until > Date.now())
              ? 'Yayın ekibi hesabıyla giriş yaptığın için reklamsız kullanıyorsun.'
              : p.active && until
              ? `Aboneliğin ${until.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} tarihine kadar geçerli; iptal etmezsen otomatik yenilenir.`
              : p.plans.length
                ? 'İstediğin zaman Google Play’den iptal edebilirsin.'
                : p.available === false
                  ? 'Abonelik çok yakında satışta.'
                  : 'Fiyat yükleniyor…'}
          </Text>
        </View>

        {PERKS.map((x) => (
          <View key={x.text} style={styles.perk}>
            <Ionicons name={x.icon} size={20} color={colors.accent} />
            <Text style={{ color: colors.text, fontSize: 15, flex: 1 }}>{x.text}</Text>
          </View>
        ))}

        {!p.active && p.plans.length > 1
          ? p.plans.map((x) => {
              const on = chosen?.id === x.id;
              return (
                <Pressable
                  key={x.id}
                  onPress={() => setPlan(x.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.plan, { borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.accentSoft : colors.surface }]}
                >
                  <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.accent : colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{x.id === 'yillik' ? 'Yıllık' : 'Aylık'}</Text>
                    <Text style={{ color: colors.textSoft, fontSize: 13.5 }}>
                      {x.id === 'yillik' && x.amount > 0 ? `Aylık ${(x.amount / 12).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}'ye denk gelir` : 'Her ay yenilenir'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{x.price}</Text>
                    {x.id === 'yillik' && saving > 0 ? (
                      <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                        <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '800' }}>%{saving} avantajlı</Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              );
            })
          : null}

        {p.error ? <Text style={{ color: '#E53935', fontSize: 13.5 }}>{p.error}</Text> : null}

        {p.team && !(p.until > Date.now()) ? null : p.active ? (
          <Button label="Aboneliği yönet" icon="settings-outline" variant="secondary" onPress={() => WebBrowser.openBrowserAsync(MANAGE_URL).catch(() => undefined)} />
        ) : (
          <Button
            label={chosen ? `Abone ol · ${chosen.price}/${chosen.id === 'yillik' ? 'yıl' : 'ay'}` : 'Abone ol'}
            icon="card-outline"
            busy={p.busy}
            disabled={!p.available}
            onPress={() => (track.purchaseStart(), subscribe(chosen?.id ?? 'aylik'))}
          />
        )}
        <Button label="Satın alımları geri yükle" variant="ghost" onPress={() => restore(true)} />
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
          {Platform.OS === 'ios'
            ? 'Ödeme onaylandığında Apple Kimliği hesabından alınır. Abonelik, dönem bitmeden en az 24 saat önce iptal edilmezse aynı fiyattan otomatik yenilenir; yenileme ücreti dönem bitmeden önceki 24 saat içinde alınır. Aboneliği App Store hesap ayarlarından yönetebilir ve iptal edebilirsin.'
            : 'Ödeme Google Play hesabından alınır. Abonelik, dönem bitmeden en az 24 saat önce iptal edilmezse otomatik yenilenir. İptal ve iade Google Play üzerinden yapılır.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
          <Text onPress={() => WebBrowser.openBrowserAsync(TERMS_URL).catch(() => undefined)} style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>
            Kullanım koşulları
          </Text>
          <Text onPress={() => WebBrowser.openBrowserAsync('https://kodlune.com/orduhaber/gizlilik.html').catch(() => undefined)} style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>
            Gizlilik politikası
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, padding: 22, borderRadius: 20 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, borderWidth: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
});
