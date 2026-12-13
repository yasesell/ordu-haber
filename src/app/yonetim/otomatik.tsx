import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text, TextInput } from '../../components/Text';
import { Button, Card, SectionLabel } from '../../components/ui';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { useSources } from '../../lib/hooks';
import { CATEGORIES, timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';

export default function AutoNotify() {
  return (
    <AdminGate need="admin" title="Otomatik bildirim">
      <Settings />
    </AdminGate>
  );
}

const CATS = CATEGORIES.filter((c) => c !== 'Tümü');

function Settings() {
  const { colors } = useApp();
  const { sources } = useSources();
  const [info, setInfo] = useState<admin.NotifyInfo | null>(null);
  const [s, setS] = useState<admin.NotifySettings | null>(null);
  const [kwText, setKwText] = useState('');
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<admin.NotifyPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      admin
        .getNotify()
        .then((r) => {
          setInfo(r);
          setS(r.settings);
          setKwText(r.settings.keywords.join(', '));
        })
        .catch((e) => Alert.alert('Yüklenemedi', errorText(e)));
    }, []),
  );

  if (!s) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.accent} />;

  const set = (p: Partial<admin.NotifySettings>) => setS({ ...s, ...p });
  const current = (): admin.NotifySettings => ({
    ...s,
    keywords: kwText.split(',').map((k) => k.trim()).filter((k) => k.length >= 2),
  });
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    setSaving(true);
    try {
      await admin.saveNotify(current());
      Alert.alert('Kaydedildi', s.autoEnabled ? 'Otomatik bildirim yeni kurallarla çalışacak.' : 'Otomatik bildirim kapalı.');
    } catch (e) {
      Alert.alert('Kaydedilemedi', errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setPreviewing(true);
    try {
      setPreview(await admin.previewNotify(current()));
    } catch (e) {
      Alert.alert('Denenemedi', errorText(e));
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <ScreenHeader back title="Otomatik bildirim" subtitle="Son dakika haberleri kendiliğinden gider" />

      <Card>
        <View style={styles.switchRow}>
          <Ionicons name="flash" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: 15.5, fontWeight: '700' }}>Otomatik "son dakika" bildirimi</Text>
            <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>
              Bugün {info?.today ?? 0}/{s.dailyMax} gönderildi{info?.last_at ? ` · son ${timeAgo(info.last_at)}` : ''}
            </Text>
          </View>
          <Switch value={s.autoEnabled} onValueChange={(v) => set({ autoEnabled: v })} trackColor={{ true: colors.accent }} />
        </View>
      </Card>

      <SectionLabel>Anahtar kelimeler</SectionLabel>
      <View style={{ marginHorizontal: 16 }}>
        <TextInput
          value={kwText}
          onChangeText={setKwText}
          multiline
          placeholder="son dakika, flaş, acı haber"
          placeholderTextColor={colors.muted}
          style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
        />
        <Text style={[styles.hint, { color: colors.muted }]}>
          Virgülle ayır. Başlığında bunlardan biri geçen yeni haber bildirilir (büyük/küçük harf fark etmez).
        </Text>
      </View>

      <SectionLabel>Bu kategorilerdeki her haber</SectionLabel>
      <Chips items={CATS.map((c) => ({ id: c, label: c }))} selected={s.categories} onToggle={(c) => set({ categories: toggle(s.categories, c) })} />
      <Text style={[styles.hint, { color: colors.muted, marginHorizontal: 20 }]}>Seçmezsen yalnızca anahtar kelimeler kullanılır.</Text>

      <SectionLabel>Kaynaklar</SectionLabel>
      <Chips items={sources.map((x) => ({ id: x.id, label: x.name }))} selected={s.sources} onToggle={(id) => set({ sources: toggle(s.sources, id) })} />
      <Text style={[styles.hint, { color: colors.muted, marginHorizontal: 20 }]}>Hiçbiri seçili değilse tüm kaynaklar geçerlidir.</Text>

      <SectionLabel>Sınırlar</SectionLabel>
      <Card>
        <Stepper label="İki bildirim arası en az" unit="dk" value={s.minGapMin} step={5} min={5} max={720} onChange={(v) => set({ minGapMin: v })} />
        <Stepper label="Günde en fazla" unit="bildirim" value={s.dailyMax} step={1} min={0} max={50} onChange={(v) => set({ dailyMax: v })} />
        <Stepper label="Sessiz saat başlangıcı" unit=":00" value={s.quietStart} step={1} min={0} max={23} wrap onChange={(v) => set({ quietStart: v })} />
        <Stepper label="Sessiz saat bitişi" unit=":00" value={s.quietEnd} step={1} min={0} max={23} wrap onChange={(v) => set({ quietEnd: v })} />
        <Stepper label="Haber en fazla şu kadar eski" unit="dk" value={s.maxAgeMin} step={15} min={15} max={1440} onChange={(v) => set({ maxAgeMin: v })} last />
      </Card>
      <Text style={[styles.hint, { color: colors.muted, marginHorizontal: 20 }]}>
        Sessiz saatlerde (İstanbul saati) bildirim gönderilmez. Aynı haber hiçbir zaman iki kez bildirilmez. Elle gönderdiğin bildirimler de aradaki süreyi başlatır.
      </Text>

      <SectionLabel>Bildirim başlığı</SectionLabel>
      <View style={{ marginHorizontal: 16 }}>
        <TextInput
          value={s.titlePrefix}
          onChangeText={(t) => set({ titlePrefix: t })}
          maxLength={30}
          style={[styles.input, { minHeight: 48, backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
        />
        <Text style={[styles.hint, { color: colors.muted }]}>Görünüm: "{s.titlePrefix || 'Son dakika'} · Kaynak adı"</Text>
      </View>

      <View style={{ marginHorizontal: 16, marginTop: 20, gap: 10 }}>
        <Button label="Kaydet" icon="checkmark" busy={saving} onPress={save} />
        <Button label="Son 24 saatte neler bildirilirdi?" icon="flask-outline" variant="secondary" busy={previewing} onPress={test} />
      </View>

      {preview && (
        <>
          <SectionLabel>{`Kurala uyan ${preview.count} haber (24 saat)`}</SectionLabel>
          <Card>
            {preview.items.length === 0 ? (
              <Text style={{ color: colors.muted, paddingVertical: 14 }}>Bu kurallarla son 24 saatte hiçbir haber eşleşmedi.</Text>
            ) : (
              preview.items.map((a, i) => (
                <Pressable
                  key={a.id}
                  onPress={() => router.push({ pathname: '/haber/[id]', params: { id: a.id } })}
                  style={[styles.prev, i < preview.items.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
                >
                  <Text numberOfLines={2} style={{ color: colors.text, fontWeight: '700', fontSize: 14.5 }}>
                    {a.title}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>
                    {timeAgo(a.published_at)} · eşleşme: {a.why}
                  </Text>
                </Pressable>
              ))
            )}
          </Card>
          <Text style={[styles.hint, { color: colors.muted, marginHorizontal: 20 }]}>
            Sınırlar yüzünden bunların hepsi gitmez; en fazla günde {s.dailyMax}, {s.minGapMin} dakikada bir.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

function Chips({ items, selected, onToggle }: { items: { id: string; label: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  const { colors } = useApp();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 16 }}>
      {items.map((it) => {
        const on = selected.includes(it.id);
        return (
          <Pressable
            key={it.id}
            onPress={() => onToggle(it.id)}
            style={[styles.chip, { backgroundColor: on ? colors.accent : colors.surface, borderColor: on ? colors.accent : colors.border }]}
          >
            {on ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
            <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 13.5 }}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({
  label,
  unit,
  value,
  step,
  min,
  max,
  wrap,
  onChange,
  last,
}: {
  label: string;
  unit: string;
  value: number;
  step: number;
  min: number;
  max: number;
  wrap?: boolean;
  onChange: (v: number) => void;
  last?: boolean;
}) {
  const { colors } = useApp();
  const move = (d: number) => {
    let v = value + d * step;
    if (wrap) v = ((v - min + (max - min + 1)) % (max - min + 1)) + min;
    onChange(Math.min(max, Math.max(min, v)));
  };
  const shown = unit === ':00' ? `${String(value).padStart(2, '0')}:00` : `${value} ${unit}`;
  return (
    <View style={[styles.step, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
      <Text style={{ flex: 1, color: colors.text, fontSize: 14.5, fontWeight: '600' }}>{label}</Text>
      <Pressable onPress={() => move(-1)} hitSlop={8} style={[styles.stepBtn, { backgroundColor: colors.surface2 }]} accessibilityLabel={`${label} azalt`}>
        <Ionicons name="remove" size={16} color={colors.text} />
      </Pressable>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14.5, minWidth: 92, textAlign: 'center' }}>{shown}</Text>
      <Pressable onPress={() => move(1)} hitSlop={8} style={[styles.stepBtn, { backgroundColor: colors.surface2 }]} accessibilityLabel={`${label} artır`}>
        <Ionicons name="add" size={16} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: 80, fontSize: 15.5, textAlignVertical: 'top' },
  hint: { fontSize: 12.5, lineHeight: 17, marginTop: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  prev: { paddingVertical: 11 },
});
