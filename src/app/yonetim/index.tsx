import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, Card, ListRow, SectionLabel } from '../../components/ui';
import * as admin from '../../lib/admin';
import { timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';
import { useSources } from '../../lib/hooks';
import { errorText } from '../../lib/firebase';

export default function AdminHome() {
  return (
    <AdminGate title="Yönetim">
      <Dashboard />
    </AdminGate>
  );
}

function Dashboard() {
  const { colors, account } = useApp();
  const full = account?.role === 'admin';
  const [stats, setStats] = useState<admin.AdminStats | null>(null);
  const [ins, setIns] = useState<admin.Insights | null>(null);
  const [auto, setAuto] = useState<admin.NotifyInfo | null>(null);
  const { map: srcMap } = useSources();
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [fetching, setFetching] = useState(false);

  const load = useCallback(async () => {
    try {
      setStats(await admin.stats());
      setError(null);
      admin.insights().then(setIns, () => {});
      if (account?.role === 'admin') admin.getNotify().then(setAuto, () => {});
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const fetchNow = async () => {
    setFetching(true);
    try {
      const r = await admin.runFetch();
      const ok = r.filter((x) => x.ok);
      const bad = r.filter((x) => !x.ok);
      const total = ok.reduce((n, x) => n + (x.count ?? 0), 0);
      Alert.alert(
        'Kaynaklar güncellendi',
        `${ok.length} kaynaktan ${total} haber okundu.` + (bad.length ? `\n\nHata: ${bad.map((b) => `${b.id} (${b.error})`).join(', ')}` : ''),
      );
      load();
    } catch (e) {
      Alert.alert('Güncellenemedi', errorText(e));
    } finally {
      setFetching(false);
    }
  };

  const tiles: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap; tone?: string }[] = stats
    ? [
        { label: 'Son 24 saat', value: String(stats.today), icon: 'flash-outline' },
        { label: 'Toplam haber', value: String(stats.articles), icon: 'newspaper-outline' },
        { label: 'Aktif kaynak', value: String(stats.sources_active), icon: 'albums-outline', tone: stats.sources_error ? '#E36414' : undefined },
        { label: 'Üye', value: String(stats.users), icon: 'people-outline' },
      ]
    : [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
    >
      <ScreenHeader back title="Yönetim" subtitle={stats?.last_fetch ? `Son güncelleme ${timeAgo(stats.last_fetch)}` : undefined} />

      {error ? <Text style={{ color: '#E53935', marginHorizontal: 20, marginBottom: 8 }}>{error}</Text> : null}

      <View style={styles.grid}>
        {tiles.map((t) => (
          <View key={t.label} style={[styles.tile, { backgroundColor: colors.surface }]}>
            <Ionicons name={t.icon} size={20} color={t.tone ?? colors.accent} />
            <Text style={{ color: colors.text, fontSize: 26, fontWeight: '800', marginTop: 8 }}>{t.value}</Text>
            <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '600' }}>{t.label}</Text>
          </View>
        ))}
      </View>

      {stats && stats.sources_error > 0 && (
        <Pressable onPress={() => router.push('/yonetim/kaynaklar')} style={[styles.warn, { backgroundColor: '#E3641422' }]}>
          <Ionicons name="warning-outline" size={19} color="#E36414" />
          <Text style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' }}>
            {stats.sources_error} aktif kaynak son denemede okunamadı.
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.muted} />
        </Pressable>
      )}

      <View style={{ marginHorizontal: 16, marginTop: 12 }}>
        <Button label={fetching ? 'Kaynaklar okunuyor…' : 'Tüm kaynakları şimdi güncelle'} icon="refresh" busy={fetching} onPress={fetchNow} />
      </View>

      {full && <SectionLabel>Bildirimler</SectionLabel>}
      {full && <Card>
        <ListRow
          icon="flash-outline"
          label="Otomatik son dakika"
          value={auto ? (auto.settings.autoEnabled ? `Açık · bugün ${auto.today}/${auto.settings.dailyMax}` : 'Kapalı') : undefined}
          onPress={() => router.push('/yonetim/otomatik')}
        />
        <ListRow icon="send-outline" label="Elle bildirim gönder" onPress={() => router.push('/yonetim/bildirim')} />
        <ListRow
          icon="time-outline"
          label="Bildirim geçmişi"
          value={ins ? `7 günde ${ins.notifications_week}` : undefined}
          onPress={() => router.push('/yonetim/gecmis')}
          last
        />
      </Card>}

      <SectionLabel>Yönet</SectionLabel>
      <Card>
        <ListRow icon="megaphone-outline" label="Okur ihbarları" onPress={() => router.push('/yonetim/ihbarlar')} />
        <ListRow icon="sunny-outline" label="Sabah ve akşam bülteni" onPress={() => router.push('/yonetim/bulten')} />
        <ListRow icon="storefront-outline" label="Yerel reklamlar" onPress={() => router.push('/yonetim/reklamlar')} />
        <ListRow icon="stats-chart-outline" label="Kaynaklara giden okur" onPress={() => router.push('/yonetim/raporlar')} />
        {full && <ListRow icon="albums-outline" label="Kaynaklar" value={stats ? String(stats.sources_active) : undefined} onPress={() => router.push('/yonetim/kaynaklar')} />}
        <ListRow
          icon="newspaper-outline"
          label="Haberler"
          value={stats ? `${stats.pinned ? '1 manşet · ' : ''}${stats.hidden} gizli` : undefined}
          onPress={() => router.push('/yonetim/haberler')}
        />
        {full && <ListRow icon="people-outline" label="Üyeler" value={stats ? String(stats.users) : undefined} onPress={() => router.push('/yonetim/uyeler')} />}
        {full && <ListRow icon="list-outline" label="İşlem kaydı" onPress={() => router.push('/yonetim/hareketler')} />}
        {full && <ListRow icon="shield-checkmark-outline" label="Yöneticiler" onPress={() => router.push('/yonetim/yoneticiler')} last />}
      </Card>

      {ins && (
        <>
          <SectionLabel>Son 7 gün</SectionLabel>
          <Card style={{ paddingVertical: 14 }}>
            <Bars data={ins.days.map((d) => ({ label: dayLabel(d.day), value: d.count }))} color={colors.accent} />
          </Card>
          <SectionLabel>Kategoriler (7 gün)</SectionLabel>
          <Card style={{ paddingVertical: 10 }}>
            {ins.categories.slice(0, 8).map((c) => (
              <Meter key={c.name} label={c.name} value={c.count} max={ins.categories[0]?.count ?? 1} color={colors.accent} />
            ))}
          </Card>
          <SectionLabel>Kaynaklar (7 gün)</SectionLabel>
          <Card style={{ paddingVertical: 10 }}>
            {ins.sources.map((x) => (
              <Meter key={x.id} label={srcMap[x.id]?.name ?? x.id} value={x.count} max={ins.sources[0]?.count ?? 1} color={srcMap[x.id]?.color ?? colors.accent} />
            ))}
          </Card>
        </>
      )}

      {stats && (
        <>
          <SectionLabel>Kullanım</SectionLabel>
          <Card>
            <ListRow icon="person-add-outline" label="Son 7 günde yeni üye" value={String(stats.users_week)} />
            <ListRow icon="bookmark-outline" label="Bulutta kaydedilen haber" value={String(stats.bookmarks)} last />
          </Card>
          <Text style={{ color: colors.muted, fontSize: 12, marginHorizontal: 20, marginTop: 10, lineHeight: 17 }}>
            Üyeler, uygulamaya Google ile giriş yapmış kişilerdir.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const dayLabel = (d: string) => DAYS[new Date(`${d}T12:00:00`).getDay()];

function Bars({ data, color }: { data: { label: string; value: number }[]; color: string }) {
  const { colors } = useApp();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140 }}>
      {data.map((d, i) => (
        <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessibilityLabel={`${d.label}: ${d.value} haber`}>
          <Text style={{ color: colors.textSoft, fontSize: 11, fontWeight: '700' }}>{d.value}</Text>
          <View
            style={{
              width: '70%',
              height: Math.max(3, (d.value / max) * 92),
              backgroundColor: i === data.length - 1 ? color : `${color}88`,
              borderTopLeftRadius: 4,
              borderTopRightRadius: 4,
            }}
          />
          <Text style={{ color: colors.muted, fontSize: 11 }}>{d.label}</Text>
        </View>
      ))}
    </View>
  );
}

function Meter({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const { colors } = useApp();
  return (
    <View style={{ paddingVertical: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
        <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: colors.textSoft, fontSize: 13, fontWeight: '700' }}>{value}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2 }}>
        <View style={{ height: 6, borderRadius: 3, width: `${Math.max(2, (value / max) * 100)}%`, backgroundColor: color }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 8 },
  tile: { width: '48%', flexGrow: 1, padding: 14, borderRadius: 18, marginHorizontal: 2 },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 16 },
});
