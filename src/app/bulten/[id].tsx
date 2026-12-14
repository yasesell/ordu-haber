import { doc, getDoc } from '@react-native-firebase/firestore';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SourceLogo } from '../../components/SourceLogo';
import { Text } from '../../components/Text';
import { db } from '../../lib/firebase';
import { useSources } from '../../lib/hooks';
import { useApp } from '../../lib/store';
import { weatherInfo } from '../../lib/today';

type Bulletin = {
  kind: 'sabah' | 'aksam';
  day: string;
  items: { id: string; sourceId: string; title: string; imageUrl: string | null }[];
  weather: { code: number; max: number; min: number; rain: number } | null;
  findik: { label: string; tl: number } | null;
};

/** Sabah / akşam bülteni: bildirime dokununca açılır */
export default function BulletinScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useApp();
  const { map } = useSources();
  const [b, setB] = useState<Bulletin | null | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    getDoc(doc(db(), 'bulletins', id))
      .then((d) => setB((d.data() as Bulletin) ?? null))
      .catch(() => setB(null));
  }, [id]);

  const title = b ? (b.kind === 'sabah' ? 'Sabah bülteni' : 'Akşam bülteni') : 'Bülten';
  const w = b?.weather ? weatherInfo(b.weather.code) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title={title} subtitle={b?.day ? b.day.split('-').reverse().join('.') : undefined} />
      {b === undefined ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : null}
      {b === null ? <EmptyState icon="newspaper-outline" title="Bülten bulunamadı" text="Bu bültenin süresi dolmuş olabilir." /> : null}
      {b ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
          {(b.weather || b.findik) && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {b.weather && w ? (
                <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 14 }}>
                  <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700' }}>Ordu hava</Text>
                  <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 4 }}>{`${b.weather.min}° / ${b.weather.max}°`}</Text>
                  <Text style={{ color: colors.textSoft, fontSize: 13 }}>{`${w.text}${b.weather.rain >= 40 ? ` · yağış %${b.weather.rain}` : ''}`}</Text>
                </View>
              ) : null}
              {b.findik ? (
                <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 14 }}>
                  <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700' }}>Fındık</Text>
                  <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 4 }}>{`${b.findik.tl} TL`}</Text>
                  <Text numberOfLines={1} style={{ color: colors.textSoft, fontSize: 13 }}>{b.findik.label}</Text>
                </View>
              ) : null}
            </View>
          )}
          {b.items.map((it, i) => {
            const src = map[it.sourceId];
            return (
              <Pressable
                key={it.id}
                onPress={() => router.push({ pathname: '/haber/[id]', params: { id: it.id, from: 'bulten' } })}
                style={{ flexDirection: 'row', gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 12, alignItems: 'center' }}
                accessibilityRole="button"
                accessibilityLabel={`${i + 1}. haber: ${it.title}`}
              >
                <Text style={{ color: colors.accent, fontSize: 22, fontWeight: '800', width: 22 }}>{i + 1}</Text>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: colors.text, fontSize: 15.5, fontWeight: '700', lineHeight: 21 }}>{it.title}</Text>
                  {src ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <SourceLogo source={src} size={16} />
                      <Text style={{ color: colors.muted, fontSize: 12.5 }}>{src.name}</Text>
                    </View>
                  ) : null}
                </View>
                {it.imageUrl ? <Image source={it.imageUrl} style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: colors.surface2 }} contentFit="cover" /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}
