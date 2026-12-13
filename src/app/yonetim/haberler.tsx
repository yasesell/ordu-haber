import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text, TextInput } from '../../components/Text';
import * as admin from '../../lib/admin';
import { useSources } from '../../lib/hooks';
import { CATEGORIES, timeAgo } from '../../lib/news';
import { Button } from '../../components/ui';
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
  const { colors, account } = useApp();
  const full = account?.role === 'admin';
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

  const [sel, setSel] = useState<admin.AdminArticle | null>(null);
  const [mode, setMode] = useState<'menu' | 'title' | 'category'>('menu');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const act = (a: admin.AdminArticle) => {
    setMode('menu');
    setSel(a);
  };
  const close = () => setSel(null);
  const run = async (fn: () => Promise<unknown>, after: () => void, done?: string) => {
    setBusy(true);
    try {
      await fn();
      after();
      close();
      if (done) Alert.alert('Tamam', done);
    } catch (e) {
      Alert.alert('Yapılamadı', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const sheet = sel && (() => {
    const a = sel;
    const pinned = !!a.pinned_at;
    if (mode === 'title')
      return (
        <View style={{ gap: 12 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Başlığı düzenle</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            autoFocus
            maxLength={300}
            style={[styles.edit, { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text }]}
          />
          <Text style={{ color: colors.muted, fontSize: 12.5 }}>Kaynak sonraki okumada bu başlığı değiştirmez.</Text>
          <Button
            label="Kaydet"
            icon="checkmark"
            busy={busy}
            disabled={draft.trim().length < 5}
            onPress={() => run(() => admin.updateArticle(a.id, { title: draft.trim() }), () => patch(a.id, { title: draft.trim() }))}
          />
        </View>
      );
    if (mode === 'category')
      return (
        <View style={{ gap: 12 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Kategori</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CATEGORIES.filter((c) => c !== 'Tümü').map((c) => {
              const on = a.category === c;
              return (
                <Pressable
                  key={c}
                  disabled={busy}
                  onPress={() => run(() => admin.updateArticle(a.id, { category: c }), () => patch(a.id, { category: c }))}
                  style={[styles.chip, { backgroundColor: on ? colors.accent : colors.bg, borderColor: on ? colors.accent : colors.border }]}
                >
                  <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 13.5 }}>{c}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    const items: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean }[] = [
      {
        icon: pinned ? 'pin-outline' : 'pin',
        label: pinned ? 'Manşetten kaldır' : 'Manşete sabitle',
        onPress: () => run(() => admin.setPinned(a.id, !pinned), () => patch(a.id, { pinned_at: pinned ? null : new Date().toISOString(), is_hidden: false })),
      },
      ...(pinned || !full
        ? []
        : [
            {
              icon: 'megaphone-outline' as const,
              label: 'Manşet + hemen bildirim',
              onPress: () =>
                run(
                  () => admin.setPinned(a.id, true, true),
                  () => patch(a.id, { pinned_at: new Date().toISOString(), is_hidden: false }),
                  'Haber manşete sabitlendi ve bildirim gönderildi.',
                ),
            },
          ]),
      {
        icon: 'create-outline',
        label: 'Bu haberle bildirim yaz',
        onPress: () => {
          close();
          router.push({ pathname: '/yonetim/bildirim', params: { articleId: a.id } });
        },
      },
      {
        icon: 'text-outline',
        label: 'Başlığı düzenle',
        onPress: () => {
          setDraft(a.title);
          setMode('title');
        },
      },
      { icon: 'pricetag-outline', label: `Kategori: ${a.category ?? 'yok'}`, onPress: () => setMode('category') },
      {
        icon: 'open-outline',
        label: 'Uygulamada aç',
        onPress: () => {
          close();
          router.push({ pathname: '/haber/[id]', params: { id: a.id } });
        },
      },
      {
        icon: a.is_hidden ? 'eye-outline' : 'eye-off-outline',
        label: a.is_hidden ? 'Yeniden göster' : 'Gizle',
        danger: !a.is_hidden,
        onPress: () => run(() => admin.setHidden(a.id, !a.is_hidden), () => patch(a.id, a.is_hidden ? { is_hidden: false } : { is_hidden: true, pinned_at: null })),
      },
    ];
    const shown = full ? items : items.filter((it) => it.label !== 'Bu haberle bildirim yaz');
    return (
      <View>
        <Text numberOfLines={2} style={{ color: colors.text, fontWeight: '800', fontSize: 15.5, marginBottom: 6 }}>
          {a.title}
        </Text>
        {shown.map((it) => (
          <Pressable key={it.label} disabled={busy} onPress={it.onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
            <Ionicons name={it.icon} size={20} color={it.danger ? '#C62828' : colors.accent} />
            <Text style={{ color: it.danger ? '#C62828' : colors.text, fontSize: 15, fontWeight: '600' }}>{it.label}</Text>
          </Pressable>
        ))}
        {busy ? <ActivityIndicator color={colors.accent} style={{ marginTop: 6 }} /> : null}
      </View>
    );
  })();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Haberler" subtitle="Dokun: manşet, bildirim, düzenle, gizle" />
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
      <Modal visible={!!sel} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Pressable style={styles.backdrop} onPress={close} />
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <View style={[styles.grip, { backgroundColor: colors.border }]} />
            {sheet}
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  backdrop: { flex: 1, backgroundColor: '#0008' },
  sheet: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  edit: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: 90, fontSize: 15.5, textAlignVertical: 'top' },
});
