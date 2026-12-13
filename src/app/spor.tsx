import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { EmptyState } from '../components/cards';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { SectionLabel } from '../components/ui';
import { timeAgo } from '../lib/news';
import { useApp } from '../lib/store';
import { fetchSports, type League } from '../lib/today';

/** Ordu takımlarının ligleri: TFF resmi puan cetvelleri */
export default function SportsScreen() {
  const { colors } = useApp();
  const [data, setData] = useState<{ leagues: League[]; updatedAt: string | null } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchSports().then(setData, () => setError(true));
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Puan durumu" subtitle={data?.updatedAt ? `TFF · ${timeAgo(data.updatedAt)} güncellendi` : 'Ordu takımları'} />
      {!data && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : null}
      {error || (data && !data.leagues.length) ? <EmptyState icon="football-outline" title="Puan durumu şu an alınamadı" text="Biraz sonra tekrar dene." /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {data?.leagues.map((lg) => (
          <View key={lg.id}>
            <SectionLabel>{`${lg.name}${lg.group ? ` · ${lg.group} Grup` : ''}`}</SectionLabel>
            <View style={[styles.table, { backgroundColor: colors.surface }]}>
              <View style={[styles.row, { borderBottomColor: colors.border }]}>
                <Text style={[styles.pos, styles.head, { color: colors.muted }]}>#</Text>
                <Text style={[styles.team, styles.head, { color: colors.muted }]}>Takım</Text>
                {['O', 'G', 'B', 'M', 'AV', 'P'].map((h) => (
                  <Text key={h} style={[styles.num, styles.head, { color: colors.muted }]}>
                    {h}
                  </Text>
                ))}
              </View>
              {lg.rows.map((r) => (
                <View key={r.pos} style={[styles.row, { borderBottomColor: colors.border }, r.ordu && { backgroundColor: colors.accentSoft }]}>
                  <Text style={[styles.pos, { color: r.ordu ? colors.accent : colors.textSoft, fontWeight: '800' }]}>{r.pos}</Text>
                  <Text numberOfLines={1} style={[styles.team, { color: r.ordu ? colors.accent : colors.text, fontWeight: r.ordu ? '800' : '600' }]}>
                    {r.team}
                  </Text>
                  {[r.o, r.g, r.b, r.m, r.av, r.p].map((n, i) => (
                    <Text key={i} style={[styles.num, { color: colors.text, fontWeight: i === 5 ? '800' : '500' }]}>
                      {n}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
            <Pressable onPress={() => WebBrowser.openBrowserAsync(lg.source).catch(() => undefined)} style={styles.src} accessibilityRole="link">
              <Ionicons name="open-outline" size={13} color={colors.muted} />
              <Text style={{ color: colors.muted, fontSize: 12 }}>Kaynak: TFF resmi puan cetveli</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  table: { marginHorizontal: 12, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  head: { fontSize: 11.5, fontWeight: '800' },
  pos: { width: 24, fontSize: 13, textAlign: 'center' },
  team: { flex: 1, fontSize: 13.5, paddingHorizontal: 6 },
  num: { width: 30, fontSize: 13, textAlign: 'center' },
  src: { flexDirection: 'row', alignItems: 'center', gap: 4, marginHorizontal: 20, marginTop: 6 },
});
