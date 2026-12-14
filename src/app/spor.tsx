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
import { fetchSports, type League, type Match } from '../lib/today';
import { Switch } from 'react-native';

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function matchDay(m: Match) {
  const [y, mo, d] = m.date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12));
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const label = m.date === today ? 'Bugün' : `${d} ${MONTHS[mo - 1]} ${DAYS[dt.getUTCDay()]}`;
  return `${label}${m.time ? ` · ${m.time}` : ''}`;
}

function MatchRow({ m }: { m: Match }) {
  const { colors } = useApp();
  const isOrdu = (t: string) => /ordu|fatsa|ünye|perşembe|korgan|kumru|gölköy/i.test(t);
  return (
    <View style={[styles.match, { borderBottomColor: colors.border }]} accessible accessibilityLabel={`${m.home} ${m.score ? `${m.score[0]}, ${m.score[1]}` : 'karşı'} ${m.away}. ${matchDay(m)}`}>
      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>{`${matchDay(m)} · ${m.league}${m.week ? ` · ${m.week}. hafta` : ''}`}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: isOrdu(m.home) ? colors.accent : colors.text, fontWeight: isOrdu(m.home) ? '800' : '600', fontSize: 14.5 }}>{m.home}</Text>
        <View style={[styles.score, { backgroundColor: m.score ? colors.accent : colors.surface2 }]}>
          <Text style={{ color: m.score ? '#fff' : colors.textSoft, fontWeight: '800', fontSize: 15 }}>{m.score ? `${m.score[0]} - ${m.score[1]}` : m.time ?? '-'}</Text>
        </View>
        <Text numberOfLines={1} style={{ flex: 1, color: isOrdu(m.away) ? colors.accent : colors.text, fontWeight: isOrdu(m.away) ? '800' : '600', fontSize: 14.5 }}>{m.away}</Text>
      </View>
    </View>
  );
}

/** Ordu takımlarının ligleri: TFF resmi puan cetvelleri */
export default function SportsScreen() {
  const { colors, notify, notifyMatch, setNotifyPrefs, setNotify } = useApp();
  const [data, setData] = useState<{ leagues: League[]; matches: Match[]; updatedAt: string | null } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchSports().then(setData, () => setError(true));
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Spor" subtitle={data?.updatedAt ? `TFF · ${timeAgo(data.updatedAt)} güncellendi` : 'Ordu takımları'} />
      {!data && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : null}
      {error || (data && !data.leagues.length) ? <EmptyState icon="football-outline" title="Puan durumu şu an alınamadı" text="Biraz sonra tekrar dene." /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {data?.matches.length ? (
          <View>
            <SectionLabel>Bu haftanın maçları</SectionLabel>
            <View style={[styles.table, { backgroundColor: colors.surface }]}>
              {data.matches.map((m) => (
                <MatchRow key={m.id} m={m} />
              ))}
            </View>
          </View>
        ) : null}
        <View style={[styles.table, styles.notifyCard, { backgroundColor: colors.surface }]}>
          <Ionicons name="notifications-outline" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>Maç günü bildirimi</Text>
            <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>Maç saatinden önce hatırlatma ve maç bitince sonuç</Text>
          </View>
          <Switch
            value={!!notify && notifyMatch}
            onValueChange={async (v) => {
              if (v && !notify) {
                const ok = await setNotify(true);
                if (!ok) return;
              }
              setNotifyPrefs({ notifyMatch: v });
            }}
            trackColor={{ true: colors.accent, false: colors.border }}
            thumbColor="#fff"
            accessibilityLabel="Maç günü bildirimi"
          />
        </View>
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
  match: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  score: { minWidth: 64, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, alignItems: 'center' },
  notifyCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginTop: 14 },
  table: { marginHorizontal: 12, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  head: { fontSize: 11.5, fontWeight: '800' },
  pos: { width: 24, fontSize: 13, textAlign: 'center' },
  team: { flex: 1, fontSize: 13.5, paddingHorizontal: 6 },
  num: { width: 30, fontSize: 13, textAlign: 'center' },
  src: { flexDirection: 'row', alignItems: 'center', gap: 4, marginHorizontal: 20, marginTop: 6 },
});
