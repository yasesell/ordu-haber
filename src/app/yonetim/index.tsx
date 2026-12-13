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
import { errorText } from '../../lib/firebase';

export default function AdminHome() {
  return (
    <AdminGate title="Yönetim">
      <Dashboard />
    </AdminGate>
  );
}

function Dashboard() {
  const { colors } = useApp();
  const [stats, setStats] = useState<admin.AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [fetching, setFetching] = useState(false);

  const load = useCallback(async () => {
    try {
      setStats(await admin.stats());
      setError(null);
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

      <SectionLabel>Yönet</SectionLabel>
      <Card>
        <ListRow icon="albums-outline" label="Kaynaklar" value={stats ? String(stats.sources_active) : undefined} onPress={() => router.push('/yonetim/kaynaklar')} />
        <ListRow
          icon="newspaper-outline"
          label="Haberler"
          value={stats ? `${stats.pinned ? '1 manşet · ' : ''}${stats.hidden} gizli` : undefined}
          onPress={() => router.push('/yonetim/haberler')}
        />
        <ListRow icon="notifications-outline" label="Bildirim gönder" onPress={() => router.push('/yonetim/bildirim')} />
        <ListRow icon="shield-checkmark-outline" label="Yöneticiler" onPress={() => router.push('/yonetim/yoneticiler')} last />
      </Card>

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

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 8 },
  tile: { width: '48%', flexGrow: 1, padding: 14, borderRadius: 18, marginHorizontal: 2 },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 16 },
});
