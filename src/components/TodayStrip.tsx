import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useApp } from '../lib/store';
import { fetchPrayer, fetchServices, fetchSports, fetchWeather, nextPrayer, weatherInfo, type League, type Prayer, type Services, type Weather } from '../lib/today';
import { Text } from './Text';

/** Ana akışın üstündeki "Ordu'da bugün" kartları: hava, namaz, fındık, eczane, kesinti */
export function TodayStrip() {
  const { colors, ilce } = useApp();
  const [w, setW] = useState<Weather | null>(null);
  const [p, setP] = useState<Prayer | null>(null);
  const [s, setS] = useState<Services | null>(null);
  const [lg, setLg] = useState<League[]>([]);

  useEffect(() => {
    fetchWeather(ilce).then(setW, () => setW(null));
    fetchPrayer(ilce).then(setP, () => setP(null));
    fetchServices().then(setS, () => setS(null));
    fetchSports().then((x) => setLg(x.leagues), () => setLg([]));
  }, [ilce]);

  const next = p ? nextPrayer(p) : null;
  const outages = (s?.kesintiler ?? []).filter((k) => !ilce || !k.ilceler.length || k.ilceler.includes(ilce));
  const price = s?.findik?.prices?.[0];
  const open = () => router.push('/bugun');

  // Puan durumunda en üstteki Ordu takımı
  const top = lg.flatMap((l) => l.rows.filter((r) => r.ordu)).sort((a, b) => a.pos - b.pos)[0];
  const items: { key: string; icon: keyof typeof Ionicons.glyphMap; title: string; value: string; tone?: string; to?: string }[] = [
    ...(w ? [{ key: 'hava', icon: weatherInfo(w.code).icon, title: weatherInfo(w.code).text, value: `${w.now}°` }] : []),
    ...(next ? [{ key: 'namaz', icon: 'moon-outline' as const, title: `${next.name} vakti`, value: next.time }] : []),
    ...(s?.findik ? [{ key: 'findik', icon: 'leaf-outline' as const, title: 'Fındık', value: price ? `${price.tl} ₺` : 'Bugünkü fiyat' }] : []),
    ...(top ? [{ key: 'spor', icon: 'football-outline' as const, title: top.team, value: `${top.pos}. sırada`, to: '/spor' }] : []),
    { key: 'eczane', icon: 'medkit-outline', title: 'Nöbetçi', value: 'Eczaneler' },
    ...(outages.length ? [{ key: 'kesinti', icon: 'flash-off-outline' as const, title: 'Kesinti', value: `${outages.length} duyuru`, tone: '#E36414' }] : []),
  ];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {items.map((it) => (
        <Pressable
          key={it.key}
          onPress={() => (it.to ? router.push(it.to as '/spor') : open())}
          style={({ pressed }) => [styles.card, { backgroundColor: colors.surface }, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel={`${it.title}: ${it.value}. Ordu'da bugün ayrıntıları`}
        >
          <Ionicons name={it.icon} size={18} color={it.tone ?? colors.accent} />
          <View>
            <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 11.5, fontWeight: '600' }}>
              {it.title}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
              {it.value}
            </Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingTop: 6, gap: 8 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, minWidth: 108 },
});
