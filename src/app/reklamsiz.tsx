import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button } from '../components/ui';
import { track } from '../lib/track';
import { MANAGE_URL, restore, subscribe, usePremium } from '../lib/premium';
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
              ? `Aboneliğin ${until.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} tarihine kadar geçerli; iptal etmezsen her ay yenilenir.`
              : p.price
                ? `Aylık ${p.price}. İstediğin zaman Google Play’den iptal edebilirsin.`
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

        {p.error ? <Text style={{ color: '#E53935', fontSize: 13.5 }}>{p.error}</Text> : null}

        {p.team && !(p.until > Date.now()) ? null : p.active ? (
          <Button label="Aboneliği yönet" icon="settings-outline" variant="secondary" onPress={() => WebBrowser.openBrowserAsync(MANAGE_URL).catch(() => undefined)} />
        ) : (
          <Button label={p.price ? `Abone ol · ${p.price}/ay` : 'Abone ol'} icon="card-outline" busy={p.busy} disabled={!p.available} onPress={() => (track.purchaseStart(), subscribe())} />
        )}
        <Button label="Satın alımları geri yükle" variant="ghost" onPress={() => restore(true)} />
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
          Ödeme Google Play hesabından alınır. Abonelik, dönem bitmeden en az 24 saat önce iptal edilmezse otomatik yenilenir. İptal ve iade Google Play üzerinden yapılır.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, padding: 22, borderRadius: 20 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
