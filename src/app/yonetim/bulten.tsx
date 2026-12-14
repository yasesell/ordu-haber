import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, Card, SectionLabel } from '../../components/ui';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { useApp } from '../../lib/store';

export default function BulletinAdminScreen() {
  return (
    <AdminGate title="Bülten">
      <BulletinAdmin />
    </AdminGate>
  );
}

function BulletinAdmin() {
  const { colors, account } = useApp();
  const [p, setP] = useState<admin.BulletinPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => {
    setP(null);
    admin.bulletin(false).then(setP, (e) => Alert.alert('Önizlenemedi', errorText(e)));
  };
  useEffect(load, []);

  const send = () =>
    Alert.alert('Bülteni şimdi gönder', 'Bülten bildirimi açık olan herkese hemen gönderilir. Otomatik bülten yine 08:00 ve 19:00’da gider.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Gönder',
        onPress: async () => {
          setBusy(true);
          try {
            const r = await admin.bulletin(true);
            Alert.alert(r.skipped ? 'Gönderilmedi' : 'Gönderildi', r.skipped ? 'Son saatlerde yeterli yerel haber yok (en az 3).' : `${r.count} haberlik bülten gönderildi.`);
          } catch (e) {
            Alert.alert('Gönderilemedi', errorText(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Sabah ve akşam bülteni" subtitle="Her gün 08:00 ve 19:00'da otomatik" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 20 }}>
          Bülten; manşet, son dakika bildirimi giden haberler ve farklı kaynakların en yeni haberlerinden 5 tanesini seçer. Sabah bülteninde hava durumu da yer alır.
        </Text>
        <SectionLabel>Şu an gönderilse</SectionLabel>
        {!p ? (
          <ActivityIndicator color={colors.accent} />
        ) : p.skipped ? (
          <Card>
            <Text style={{ color: colors.text }}>{`Gönderilmez: ${p.skipped} (${p.count ?? 0} haber).`}</Text>
          </Card>
        ) : (
          <Card>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>{p.title}</Text>
            <Text style={{ color: colors.textSoft, marginTop: 4 }}>{p.body}</Text>
            <View style={{ marginTop: 12, gap: 6 }}>
              {p.items?.map((t, i) => (
                <Text key={i} style={{ color: colors.text, fontSize: 14 }}>{`${i + 1}. ${t}`}</Text>
              ))}
            </View>
          </Card>
        )}
        <Button label="Önizlemeyi yenile" icon="refresh" variant="secondary" onPress={load} />
        {account?.role === 'admin' && <Button label="Şimdi gönder" icon="send-outline" busy={busy} disabled={!p || !!p.skipped} onPress={send} />}
      </ScrollView>
    </View>
  );
}
