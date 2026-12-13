import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Switch, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import * as admin from '../../lib/admin';
import { initials, timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';
import { errorText } from '../../lib/firebase';

export default function AdminSources() {
  return (
    <AdminGate need="admin" title="Kaynaklar">
      <SourcesList />
    </AdminGate>
  );
}

function SourcesList() {
  const { colors } = useApp();
  const [list, setList] = useState<admin.AdminSource[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await admin.sources());
    } catch (e) {
      Alert.alert('Yüklenemedi', errorText(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const toggle = async (s: admin.AdminSource) => {
    setList((l) => l?.map((x) => (x.id === s.id ? { ...x, is_active: !x.is_active } : x)) ?? null);
    try {
      await admin.setSourceActive(s.id, !s.is_active);
    } catch (e) {
      Alert.alert('Kaydedilemedi', errorText(e));
      load();
    }
  };

  const test = async (s: admin.AdminSource) => {
    setBusyId(s.id);
    try {
      const [r] = await admin.runFetch({ source: s.id });
      Alert.alert(s.name, r?.ok ? `${r.count} haber okundu (${r.withImage} görselli).` : `Okunamadı: ${r?.error ?? 'bilinmeyen hata'}`);
      load();
    } catch (e) {
      Alert.alert('Denenemedi', errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={list ?? []}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={
        <ScreenHeader
          back
          title="Kaynaklar"
          subtitle="Düğme: uygulamada göster / gizle"
          right={
            <Pressable
              onPress={() => router.push('/yonetim/kaynak')}
              style={[styles.add, { backgroundColor: colors.accent }]}
              accessibilityLabel="Kaynak ekle"
              hitSlop={6}
            >
              <Ionicons name="add" size={24} color="#fff" />
            </Pressable>
          }
        />
      }
      ListEmptyComponent={list === null ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : undefined}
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
      renderItem={({ item: s }) => {
        const failing = !!s.last_error;
        return (
          <Pressable
            onPress={() => router.push({ pathname: '/yonetim/kaynak', params: { id: s.id } })}
            style={({ pressed }) => [styles.card, { backgroundColor: pressed ? colors.surface2 : colors.surface }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={[styles.avatar, { backgroundColor: s.color, opacity: s.is_active ? 1 : 0.4 }]}>
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{initials(s.name)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: s.is_active ? colors.text : colors.muted, fontSize: 16, fontWeight: '800' }}>{s.name}</Text>
                <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12.5 }}>
                  {s.feed_url.replace(/^https?:\/\/(www\.)?/, '')}
                </Text>
              </View>
              <Switch
                value={s.is_active}
                onValueChange={() => toggle(s)}
                trackColor={{ true: colors.accent, false: colors.border }}
                thumbColor="#fff"
                accessibilityLabel={`${s.name} aktif`}
              />
            </View>
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: failing ? '#E36414' : s.last_ok_at ? '#2A9D4B' : colors.muted }]} />
              <Text numberOfLines={2} style={{ flex: 1, color: failing ? '#E36414' : colors.textSoft, fontSize: 12.5 }}>
                {failing
                  ? `Hata: ${s.last_error}`
                  : `${s.article_count} haber · bugün ${s.today_count}${s.latest_at ? ` · en yeni ${timeAgo(s.latest_at)}` : ''}`}
              </Text>
              <Pressable onPress={() => test(s)} disabled={busyId === s.id} style={[styles.test, { borderColor: colors.border }]} hitSlop={4}>
                {busyId === s.id ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <Text style={{ color: colors.accent, fontSize: 12.5, fontWeight: '800' }}>Şimdi oku</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        );
      }}
      ListFooterComponent={<View style={{ height: 30 }} />}
    />
  );
}

const styles = StyleSheet.create({
  add: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  card: { marginHorizontal: 16, marginBottom: 10, padding: 14, borderRadius: 18, gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  test: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, height: 30, justifyContent: 'center', minWidth: 84, alignItems: 'center' },
});
