import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text, TextInput } from '../../components/Text';
import { Button } from '../../components/ui';
import * as admin from '../../lib/admin';
import { DISTRICTS } from '../../lib/districts';
import { errorText } from '../../lib/firebase';
import { CATEGORIES, timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';

export default function TipsScreen() {
  return (
    <AdminGate title="Okur ihbarları">
      <Tips />
    </AdminGate>
  );
}

function Tips() {
  const { colors } = useApp();
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [items, setItems] = useState<admin.Tip[] | null>(null);

  const load = useCallback(async () => {
    setItems(null);
    try {
      setItems(await admin.tips(status));
    } catch (e) {
      Alert.alert('Yüklenemedi', errorText(e));
      setItems([]);
    }
  }, [status]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Okur ihbarları" subtitle="Doğrula, düzenle, yayımla ya da reddet" />
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
        {(
          [
            ['pending', 'Bekleyen'],
            ['approved', 'Yayımlanan'],
            ['rejected', 'Reddedilen'],
          ] as const
        ).map(([id, label]) => {
          const on = id === status;
          return (
            <Pressable key={id} onPress={() => setStatus(id)} style={[styles.chip, { backgroundColor: on ? colors.text : colors.surface, borderColor: on ? colors.text : colors.border }]}>
              <Text style={{ color: on ? colors.bg : colors.textSoft, fontWeight: '700', fontSize: 13.5 }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        {items === null ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} />
        ) : items.length === 0 ? (
          <EmptyState icon="megaphone-outline" title="İhbar yok" />
        ) : (
          items.map((t) => <TipCard key={t.id} t={t} onDone={load} />)
        )}
      </ScrollView>
    </View>
  );
}

function TipCard({ t, onDone }: { t: admin.Tip; onDone: () => void }) {
  const { colors } = useApp();
  const [title, setTitle] = useState(t.title);
  const [body, setBody] = useState(t.body);
  const [category, setCategory] = useState('Gündem');
  const [busy, setBusy] = useState(false);
  const pending = t.status === 'pending';

  const review = async (approve: boolean) => {
    setBusy(true);
    try {
      const r = await admin.reviewTip(t.id, approve, { title, body, category, ilce: t.ilce });
      if (approve && r.articleId) Alert.alert('Yayımlandı', 'Okur haberi akışa eklendi.', [{ text: 'Haberi aç', onPress: () => router.push({ pathname: '/haber/[id]', params: { id: r.articleId! } }) }, { text: 'Tamam' }]);
      onDone();
    } catch (e) {
      Alert.alert('Yapılamadı', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        {t.created_at ? timeAgo(t.created_at) : ''} · {t.ilce ? DISTRICTS[t.ilce] : 'ilçe yok'} · {t.name ?? ''} {t.email ? `<${t.email}>` : ''}
      </Text>
      {t.photo_url ? <Image source={t.photo_url} style={styles.photo} contentFit="cover" /> : null}
      {pending ? (
        <>
          <TextInput value={title} onChangeText={setTitle} style={[styles.input, { color: colors.text, borderColor: colors.border, fontWeight: '700' }]} multiline />
          <TextInput value={body} onChangeText={setBody} style={[styles.input, { color: colors.text, borderColor: colors.border, minHeight: 100 }]} multiline />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {CATEGORIES.filter((c) => c !== 'Tümü').map((c) => {
              const on = c === category;
              return (
                <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, { backgroundColor: on ? colors.accent : colors.bg, borderColor: on ? colors.accent : colors.border }]}>
                  <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 12.5 }}>{c}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
            Yayımlamadan önce doğrula: kişisel bilgi, iftira ya da başkasına ait fotoğraf içermesin.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Reddet" variant="secondary" busy={busy} onPress={() => review(false)} style={{ flex: 1 }} />
            <Button label="Yayımla" icon="checkmark" busy={busy} onPress={() => review(true)} style={{ flex: 1 }} />
          </View>
        </>
      ) : (
        <>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15.5 }}>{t.title}</Text>
          <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 20 }}>{t.body}</Text>
          {t.article_id ? <Button label="Yayındaki haberi aç" variant="secondary" onPress={() => router.push({ pathname: '/haber/[id]', params: { id: t.article_id! } })} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  card: { borderRadius: 18, padding: 14, gap: 10 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12 },
  input: { borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 15, textAlignVertical: 'top' },
});
