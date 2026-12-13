import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, Field } from '../../components/ui';
import * as admin from '../../lib/admin';
import { useApp } from '../../lib/store';
import { errorText } from '../../lib/firebase';

const PALETTE = ['#C62828', '#AD1457', '#6A1B9A', '#283593', '#1565C0', '#00838F', '#2E7D32', '#558B2F', '#EF6C00', '#4E342E', '#37474F', '#D7263D'];

/** "Ordu Yeni Gazete" → "orduyenigazete" */
function slug(name: string): string {
  return name
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
}

export default function SourceEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <AdminGate need="admin" title={id ? 'Kaynağı düzenle' : 'Yeni kaynak'}>
      <Editor id={id} />
    </AdminGate>
  );
}

function Editor({ id }: { id?: string }) {
  const { colors } = useApp();
  const isNew = !id;
  const [loaded, setLoaded] = useState(isNew);
  const [name, setName] = useState('');
  const [site, setSite] = useState('https://');
  const [feed, setFeed] = useState('https://');
  const [color, setColor] = useState(PALETTE[4]);
  const [sort, setSort] = useState('100');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState<'save' | 'test' | 'delete' | null>(null);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    admin
      .sources()
      .then((all) => {
        const s = all.find((x) => x.id === id);
        if (!s) throw new Error('Kaynak bulunamadı');
        setName(s.name);
        setSite(s.site_url);
        setFeed(s.feed_url);
        setColor(s.color);
        setSort(String(s.sort));
        setActive(s.is_active);
        if (s.last_error) setTestMsg({ ok: false, text: `Son deneme: ${s.last_error}` });
        setLoaded(true);
      })
      .catch((e) => Alert.alert('Açılamadı', errorText(e), [{ text: 'Tamam', onPress: () => router.back() }]));
  }, [id]);

  const urlOk = (u: string) => /^https?:\/\/[^\s/]+\.[^\s]+/.test(u.trim());
  const valid = name.trim().length >= 2 && urlOk(site) && urlOk(feed);

  const save = async (andTest = false) => {
    const sourceId = id ?? slug(name);
    if (!sourceId) return Alert.alert('Ad geçersiz', 'Kaynağın adında en az bir harf olmalı.');
    setBusy(andTest ? 'test' : 'save');
    setTestMsg(null);
    try {
      await admin.saveSource(
        {
          id: sourceId,
          name: name.trim(),
          site_url: site.trim().replace(/\/+$/, ''),
          feed_url: feed.trim(),
          color,
          sort: Number.parseInt(sort, 10) || 100,
          is_active: active,
        },
        isNew,
      );
      if (andTest) {
        const [r] = await admin.runFetch({ source: sourceId });
        setTestMsg(
          r?.ok
            ? { ok: true, text: `Çalışıyor: ${r.count} haber okundu, ${r.withImage} tanesi görselli.` }
            : { ok: false, text: `Okunamadı: ${r?.error ?? 'bilinmeyen hata'}. RSS adresini kontrol et.` },
        );
        if (isNew) router.setParams({ id: sourceId });
      } else {
        router.back();
      }
    } catch (e) {
      Alert.alert('Kaydedilemedi', errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = () =>
    Alert.alert(`${name} silinsin mi?`, 'Kaynak ve ondan gelen tüm haberler silinir. Geçici olarak kapatmak için düğmeyi kapatman yeterli.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await admin.deleteSource(id!);
            router.back();
          } catch (e) {
            Alert.alert('Silinemedi', errorText(e));
            setBusy(null);
          }
        },
      },
    ]);

  if (!loaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScreenHeader back title="Kaynağı düzenle" />
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title={isNew ? 'Yeni kaynak' : name || 'Kaynağı düzenle'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Field label="Kaynak adı" value={name} onChangeText={setName} placeholder="Ordu Yeni Gazete" autoCapitalize="words" />
          <Field label="Site adresi" value={site} onChangeText={setSite} autoCapitalize="none" keyboardType="url" placeholder="https://www.ornek.com" />
          <Field
            label="RSS adresi"
            value={feed}
            onChangeText={setFeed}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://www.ornek.com/rss"
            hint="Genelde sitenin sonuna /rss, /rss.xml ya da /feed eklenerek bulunur. Kaydet ve dene ile hemen kontrol edebilirsin."
          />

          <Text style={{ color: colors.textSoft, fontSize: 13.5, fontWeight: '700', marginBottom: 8 }}>Renk</Text>
          <View style={styles.palette}>
            {PALETTE.map((c) => (
              <Pressable
                key={c}
                onPress={() => setColor(c)}
                style={[styles.swatch, { backgroundColor: c, borderColor: color === c ? colors.text : 'transparent' }]}
                accessibilityLabel={`Renk ${c}`}
                accessibilityState={{ selected: color === c }}
              />
            ))}
          </View>

          <Field
            label="Sıra"
            value={sort}
            onChangeText={(t) => setSort(t.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            hint="Küçük sayı listede önce görünür."
          />

          <View style={[styles.switchRow, { backgroundColor: colors.surface }]}>
            <Text style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' }}>Uygulamada göster</Text>
            <Switch value={active} onValueChange={setActive} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" />
          </View>

          {testMsg && (
            <View style={[styles.msg, { backgroundColor: testMsg.ok ? '#2A9D4B22' : '#E3641422' }]}>
              <Text style={{ color: testMsg.ok ? '#2A9D4B' : '#E36414', fontSize: 14, fontWeight: '600', lineHeight: 20 }}>{testMsg.text}</Text>
            </View>
          )}

          <View style={{ gap: 10, marginTop: 8 }}>
            <Button label="Kaydet ve dene" icon="flask-outline" disabled={!valid || !!busy} busy={busy === 'test'} onPress={() => save(true)} />
            <Button label="Kaydet" variant="secondary" disabled={!valid || !!busy} busy={busy === 'save'} onPress={() => save(false)} />
            {!isNew && <Button label="Kaynağı sil" variant="ghost" icon="trash-outline" disabled={!!busy} busy={busy === 'delete'} onPress={remove} />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
  switchRow: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 14, marginBottom: 14 },
  msg: { padding: 14, borderRadius: 14, marginBottom: 6 },
});
