import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text, TextInput } from '../../components/Text';
import * as admin from '../../lib/admin';
import { useSources } from '../../lib/hooks';
import { timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';
import { errorText } from '../../lib/firebase';

type Filter = 'all' | 'pinned' | 'hidden';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'pinned', label: 'Manşet' },
  { id: 'hidden', label: 'Gizlenenler' },
];

export default function AdminArticles() {
  return (
    <AdminGate title="Haberler">
      <ArticlesList />
    </AdminGate>
  );
}

function ArticlesList() {
  const { colors } = useApp();
  const { map } = useSources();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<admin.AdminArticle[] | null>(null);
  const [more, setMore] = useState(true);
  const req = useRef(0);

  const load = useCallback(async () => {
    const id = ++req.current;
    try {
      const rows = await admin.articles({ filter, search });
      if (id !== req.current) return;
      setItems(rows);
      setMore(rows.length === 40 && filter !== 'pinned');
    } catch (e) {
      if (id === req.current) Alert.alert('Yüklenemedi', errorText(e));
    }
  }, [filter, search]);

  useEffect(() => {
    setItems(null);
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const loadMore = async () => {
    if (!more || !items?.length) return;
    setMore(false);
    try {
      const rows = await admin.articles({ filter, search, afterId: items[items.length - 1].id });
      setItems((prev) => [...(prev ?? []), ...rows.filter((r) => !prev?.some((p) => p.id === r.id))]);
      setMore(rows.length === 40);
    } catch {
      setMore(true);
    }
  };

  const patch = (id: string, change: Partial<admin.AdminArticle>) =>
    setItems((l) => l?.map((x) => (x.id === id ? { ...x, ...change } : change.pinned_at ? { ...x, pinned_at: null } : x)) ?? null);

  const act = (a: admin.AdminArticle) => {
    const pinned = !!a.pinned_at;
    Alert.alert(a.title, undefined, [
      {
        text: pinned ? 'Manşetten kaldır' : 'Manşete sabitle',
        onPress: async () => {
          try {
            await admin.setPinned(a.id, !pinned);
            patch(a.id, { pinned_at: pinned ? null : new Date().toISOString(), is_hidden: false });
          } catch (e) {
            Alert.alert('Yapılamadı', errorText(e));
          }
        },
      },
      ...(pinned
        ? []
        : [
            {
              text: 'Manşet + bildirim gönder',
              onPress: async () => {
                try {
                  await admin.setPinned(a.id, true, true);
                  patch(a.id, { pinned_at: new Date().toISOString(), is_hidden: false });
                  Alert.alert('Gönderildi', 'Haber manşete sabitlendi ve bildirim gönderildi.');
                } catch (e) {
                  Alert.alert('Yapılamadı', errorText(e));
                }
              },
            },
          ]),
      {
        text: a.is_hidden ? 'Yeniden göster' : 'Gizle',
        style: a.is_hidden ? 'default' : 'destructive',
        onPress: async () => {
          try {
            await admin.setHidden(a.id, !a.is_hidden);
            patch(a.id, a.is_hidden ? { is_hidden: false } : { is_hidden: true, pinned_at: null });
          } catch (e) {
            Alert.alert('Yapılamadı', errorText(e));
          }
        },
      },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Haberler" subtitle="Dokun: manşete sabitle ya da gizle" />
      <View style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Başlıkta ara"
          placeholderTextColor={colors.muted}
          style={{ flex: 1, color: colors.text, fontSize: 15.5, paddingVertical: 0 }}
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
          {FILTERS.map((f) => {
            const on = f.id === filter;
            return (
              <Pressable
                key={f.id}
                onPress={() => setFilter(f.id)}
                style={[styles.chip, { backgroundColor: on ? colors.text : colors.surface, borderColor: on ? colors.text : colors.border }]}
              >
                <Text style={{ color: on ? colors.bg : colors.textSoft, fontWeight: '700', fontSize: 13.5 }}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        data={items ?? []}
        keyExtractor={(a) => a.id}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          items === null ? (
            <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
          ) : (
            <EmptyState
              icon={filter === 'hidden' ? 'eye-off-outline' : filter === 'pinned' ? 'pin-outline' : 'newspaper-outline'}
              title={filter === 'hidden' ? 'Gizlenen haber yok' : filter === 'pinned' ? 'Sabitlenmiş manşet yok' : 'Haber bulunamadı'}
              text={filter === 'pinned' ? 'Bir habere dokunup "Manşete sabitle" dersen akışın en üstünde durur.' : undefined}
            />
          )
        }
        renderItem={({ item: a }) => {
          const src = map[a.source_id];
          return (
            <Pressable
              onPress={() => act(a)}
              onLongPress={() => router.push({ pathname: '/haber/[id]', params: { id: a.id } })}
              style={({ pressed }) => [styles.row, { borderBottomColor: colors.border, opacity: a.is_hidden ? 0.5 : 1 }, pressed && { backgroundColor: colors.surface2 }]}
            >
              {a.image_url ? (
                <Image source={a.image_url} style={styles.thumb} contentFit="cover" recyclingKey={a.id} />
              ) : (
                <View style={[styles.thumb, { backgroundColor: src?.color ?? colors.surface2 }]} />
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {a.pinned_at ? <Badge icon="pin" text="MANŞET" color={colors.accent} /> : null}
                  {a.is_hidden ? <Badge icon="eye-off" text="GİZLİ" color="#5F6673" /> : null}
                  <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12, flexShrink: 1 }}>
                    {src?.name ?? a.source_id} · {timeAgo(a.published_at)}
                  </Text>
                </View>
                <Text numberOfLines={2} style={{ color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 20 }}>
                  {a.title}
                </Text>
              </View>
              <Ionicons name="ellipsis-vertical" size={18} color={colors.muted} />
            </Pressable>
          );
        }}
        ListFooterComponent={<View style={{ height: 30 }} />}
      />
    </View>
  );
}

function Badge({ icon, text, color }: { icon: keyof typeof Ionicons.glyphMap; text: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: `${color}22`, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
      <Ionicons name={icon} size={10} color={color} />
      <Text style={{ color, fontSize: 10, fontWeight: '800' }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, height: 44, borderRadius: 22, paddingHorizontal: 14, borderWidth: 1 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 64, height: 64, borderRadius: 12 },
});
