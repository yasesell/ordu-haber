import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, Field } from '../../components/ui';
import * as admin from '../../lib/admin';
import { DISTRICT_LIST } from '../../lib/districts';
import { errorText } from '../../lib/firebase';
import { useApp } from '../../lib/store';

export default function HouseAdsScreen() {
  return (
    <AdminGate title="Yerel reklamlar">
      <HouseAds />
    </AdminGate>
  );
}

type Draft = Partial<admin.AdminHouseAd> & { image?: string | null; preview?: string | null };
const PLACES = [
  ['ikisi', 'Akış + haber'],
  ['akis', 'Yalnızca akış'],
  ['haber', 'Yalnızca haber altı'],
] as const;

function HouseAds() {
  const { colors, account } = useApp();
  const [ads, setAds] = useState<admin.AdminHouseAd[] | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const canEdit = account?.role === 'admin';

  const load = useCallback(async () => {
    try {
      setAds(await admin.houseAds());
    } catch (e) {
      Alert.alert('Yüklenemedi', errorText(e));
      setAds([]);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Yerel reklamlar" subtitle="Ordulu esnafın reklamları: akışta ve haber altında" />
      {!ads ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : null}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        {canEdit && <Button label="Yeni reklam" icon="add" onPress={() => setEdit({ active: true, placement: 'ikisi', weight: 1, ilceler: [] })} />}
        {ads && !ads.length ? (
          <EmptyState icon="storefront-outline" title="Henüz yerel reklam yok" text="Bir esnafın reklamını ekle: görsel, kısa metin ve bağlantı (web sitesi, WhatsApp ya da telefon)." />
        ) : null}
        {ads?.map((a) => {
          const ctr = a.last30.imps ? ((a.last30.clicks / a.last30.imps) * 100).toFixed(1) : '0';
          return (
            <Pressable
              key={a.id}
              disabled={!canEdit}
              onPress={() => setEdit({ ...a, preview: a.imageUrl })}
              style={{ backgroundColor: colors.surface, borderRadius: 14, overflow: 'hidden' }}
              accessibilityRole="button"
              accessibilityLabel={`${a.advertiser} reklamı, ${a.live ? 'yayında' : 'yayında değil'}`}
            >
              {a.imageUrl ? <Image source={a.imageUrl} style={{ width: '100%', aspectRatio: 16 / 9 }} contentFit="cover" /> : null}
              <View style={{ padding: 12, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[styles.badge, { backgroundColor: a.live ? '#2E7D3222' : colors.surface2 }]}>
                    <Text style={{ color: a.live ? '#2E7D32' : colors.muted, fontSize: 11, fontWeight: '800' }}>{a.live ? 'YAYINDA' : a.active ? 'TARİH DIŞI' : 'KAPALI'}</Text>
                  </View>
                  <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }} numberOfLines={1}>{a.advertiser}</Text>
                </View>
                {!!a.title && <Text style={{ color: colors.text }}>{a.title}</Text>}
                <Text style={{ color: colors.muted, fontSize: 12.5 }}>
                  {`${a.start ?? '…'} → ${a.end ?? '…'} · ${a.ilceler.length ? `${a.ilceler.length} ilçe` : 'tüm Ordu'} · son 30 gün: ${a.last30.imps.toLocaleString('tr-TR')} gösterim, ${a.last30.clicks.toLocaleString('tr-TR')} tıklama (%${ctr})`}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      {edit && <Editor draft={edit} onClose={(changed) => (setEdit(null), changed && load())} />}
    </View>
  );
}

function Editor({ draft, onClose }: { draft: Draft; onClose: (changed: boolean) => void }) {
  const { colors } = useApp();
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const pick = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true, aspect: [16, 9] });
    if (r.canceled || !r.assets[0]) return;
    const small = await manipulateAsync(r.assets[0].uri, [{ resize: { width: 1200 } }], { compress: 0.75, format: SaveFormat.JPEG, base64: true });
    set({ image: small.base64 ?? null, preview: small.uri });
  };

  const save = async () => {
    setBusy(true);
    try {
      const { preview, live, last30, imageUrl, ...rest } = d; // eslint-disable-line @typescript-eslint/no-unused-vars
      await admin.saveHouseAd(rest);
      onClose(true);
    } catch (e) {
      Alert.alert('Kaydedilemedi', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert('Reklamı sil', `${d.advertiser} reklamı ve sayaçları silinsin mi? Bu geri alınamaz.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          try {
            await admin.deleteHouseAd(d.id!);
            onClose(true);
          } catch (e) {
            Alert.alert('Silinemedi', errorText(e));
          }
        },
      },
    ]);

  const toggleIlce = (id: string) => set({ ilceler: d.ilceler?.includes(id) ? d.ilceler.filter((x) => x !== id) : [...(d.ilceler ?? []), id] });

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose(false)}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 8 }}>
        <ScreenHeader title={d.id ? 'Reklamı düzenle' : 'Yeni reklam'} right={<Button label="Kapat" variant="ghost" onPress={() => onClose(false)} />} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
          <Pressable onPress={pick} style={[styles.image, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Reklam görseli seç">
            {d.preview ? (
              <Image source={d.preview} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Görsel seç (16:9)</Text>
            )}
          </Pressable>
          <Field label="Reklam veren" value={d.advertiser ?? ''} onChangeText={(v) => set({ advertiser: v })} placeholder="Örn. Karadeniz Pide Salonu" maxLength={60} />
          <Field label="Başlık" value={d.title ?? ''} onChangeText={(v) => set({ title: v })} placeholder="Örn. Öğle menüsü 150 TL" maxLength={60} />
          <Field label="Kısa metin" value={d.text ?? ''} onChangeText={(v) => set({ text: v })} multiline maxLength={140} hint="En fazla 140 karakter." />
          <Field
            label="Bağlantı"
            value={d.url ?? ''}
            onChangeText={(v) => set({ url: v })}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://… ya da tel:+90452…"
            hint="Web sitesi, https://wa.me/90… (WhatsApp) ya da tel: numarası."
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Başlangıç" value={d.start ?? ''} onChangeText={(v) => set({ start: v || null })} placeholder="2026-12-15" maxLength={10} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Bitiş" value={d.end ?? ''} onChangeText={(v) => set({ end: v || null })} placeholder="2027-01-15" maxLength={10} />
            </View>
          </View>
          <Text style={[styles.label, { color: colors.textSoft }]}>Nerede gösterilsin?</Text>
          <View style={styles.wrap}>
            {PLACES.map(([id, label]) => (
              <Pressable key={id} onPress={() => set({ placement: id })} style={[styles.pill, { backgroundColor: d.placement === id ? colors.accent : colors.surface }]} accessibilityState={{ selected: d.placement === id }}>
                <Text style={{ color: d.placement === id ? '#fff' : colors.text, fontWeight: '700', fontSize: 13 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.label, { color: colors.textSoft }]}>{`İlçe hedefleme ${d.ilceler?.length ? `(${d.ilceler.length})` : '(boş = tüm Ordu)'}`}</Text>
          <View style={styles.wrap}>
            {DISTRICT_LIST.map((x) => {
              const on = !!d.ilceler?.includes(x.id);
              return (
                <Pressable key={x.id} onPress={() => toggleIlce(x.id)} style={[styles.pill, { backgroundColor: on ? colors.accent : colors.surface }]} accessibilityState={{ selected: on }}>
                  <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 13 }}>{x.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.label, { color: colors.textSoft }]}>{`Ağırlık: ${d.weight ?? 1} (birden çok reklam varken gösterilme payı)`}</Text>
          <View style={styles.wrap}>
            {[1, 2, 3, 5, 10].map((w) => (
              <Pressable key={w} onPress={() => set({ weight: w })} style={[styles.pill, { backgroundColor: d.weight === w ? colors.accent : colors.surface }]}>
                <Text style={{ color: d.weight === w ? '#fff' : colors.text, fontWeight: '700' }}>{String(w)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 16 }}>
            <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>Yayında</Text>
            <Switch value={!!d.active} onValueChange={(v) => set({ active: v })} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" />
          </View>
          <Button label="Kaydet" icon="checkmark" busy={busy} onPress={save} />
          {d.id ? <Button label="Sil" icon="trash-outline" variant="ghost" onPress={remove} style={{ marginTop: 8 }} /> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  image: { aspectRatio: 16 / 9, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 16 },
  label: { fontSize: 13.5, fontWeight: '700', marginBottom: 8, marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
});
