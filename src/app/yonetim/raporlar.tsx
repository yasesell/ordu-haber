import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SourceLogo } from '../../components/SourceLogo';
import { Text } from '../../components/Text';
import { SectionLabel } from '../../components/ui';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { useSources } from '../../lib/hooks';
import { useApp } from '../../lib/store';

export default function ReportsScreen() {
  return (
    <AdminGate title="Kaynaklara giden okur">
      <Reports />
    </AdminGate>
  );
}

function Reports() {
  const { colors, account } = useApp();
  const { sources } = useSources();
  const [data, setData] = useState<Awaited<ReturnType<typeof admin.sourceStats>> | null>(null);

  useEffect(() => {
    admin.sourceStats(30).then(setData, (e) => Alert.alert('Yüklenemedi', errorText(e)));
  }, []);

  const rows = useMemo(
    () =>
      sources
        .filter((s) => s.id !== 'okur')
        .map((s) => ({ s, st: data?.stats[s.id] ?? { views: 0, clicks: 0, days: {} } }))
        .sort((a, b) => b.st.clicks - a.st.clicks || b.st.views - a.st.views),
    [sources, data],
  );
  const total = rows.reduce((t, r) => ({ views: t.views + r.st.views, clicks: t.clicks + r.st.clicks }), { views: 0, clicks: 0 });

  const share = async (id: string, name: string) => {
    try {
      const url = await admin.sourceReportLink(id);
      await Share.share({ message: `${name} için Ordu Haber okur raporu (son 30 gün): ${url}` });
    } catch (e) {
      Alert.alert('Bağlantı oluşturulamadı', errorText(e));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Kaynaklara giden okur" subtitle="Son 30 gün" />
      {!data ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : null}
      {data ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Stat label="Sitelere giden okur" value={total.clicks} />
            <Stat label="Uygulamada okunan haber" value={total.views} />
          </View>
          <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 18 }}>
            "Sitelere giden" = haberde "Kaynakta aç"a dokunanlar. Sayım bu sürümle başladı; eski günler boş görünür.
            {account?.role === 'admin' ? ' Bir kaynağa dokunarak site sahibine gönderilecek rapor bağlantısını paylaşabilirsin (önceki bağlantı geçersiz olur).' : ''}
          </Text>
          <SectionLabel>Kaynaklar</SectionLabel>
          {rows.map(({ s, st }) => (
            <Pressable
              key={s.id}
              disabled={account?.role !== 'admin'}
              onPress={() => share(s.id, s.name)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 12 }}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}: ${st.clicks} okur siteye gitti, ${st.views} haber okundu. Rapor bağlantısını paylaş`}
            >
              <SourceLogo source={s} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{s.name}</Text>
                <Text style={{ color: colors.muted, fontSize: 12.5 }}>{`${st.views.toLocaleString('tr-TR')} okuma`}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 18 }}>{st.clicks.toLocaleString('tr-TR')}</Text>
                <Text style={{ color: colors.muted, fontSize: 11.5 }}>siteye gitti</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  const { colors } = useApp();
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 14 }}>
      <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800' }}>{value.toLocaleString('tr-TR')}</Text>
      <Text style={{ color: colors.muted, fontSize: 12.5 }}>{label}</Text>
    </View>
  );
}
