import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, Field } from '../../components/ui';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { cached, fetchArticle, type Article } from '../../lib/news';
import { useApp } from '../../lib/store';

export default function AdminNotify() {
  return (
    <AdminGate title="Bildirim gönder">
      <Composer />
    </AdminGate>
  );
}

function Composer() {
  const { colors } = useApp();
  const { articleId } = useLocalSearchParams<{ articleId?: string }>();
  const [article, setArticle] = useState<Article | null>(articleId ? cached(articleId) ?? null : null);
  const [title, setTitle] = useState('Ordu Haber');
  const [body, setBody] = useState(article?.title ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (articleId && !article)
      fetchArticle(articleId)
        .then((a) => {
          setArticle(a);
          if (a) setBody((b) => b || a.title);
        })
        .catch(() => undefined);
  }, [articleId, article]);

  const valid = title.trim().length >= 2 && body.trim().length >= 2;

  const send = () =>
    Alert.alert('Bildirim gönderilsin mi?', 'Bildirimleri açık olan tüm kullanıcılara hemen gider. Geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Gönder',
        onPress: async () => {
          setBusy(true);
          try {
            await admin.sendNotification(title.trim(), body.trim(), article?.id);
            Alert.alert('Gönderildi', 'Bildirim yola çıktı; telefonlara birkaç saniye içinde ulaşır.', [{ text: 'Tamam', onPress: () => router.back() }]);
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
      <ScreenHeader back title="Bildirim gönder" subtitle="Manşet bildirimlerini açan herkese" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {article ? (
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colors.surface, padding: 12, borderRadius: 14, marginBottom: 16 }}>
              <Ionicons name="link-outline" size={18} color={colors.accent} />
              <Text numberOfLines={2} style={{ flex: 1, color: colors.textSoft, fontSize: 13.5 }}>
                Dokununca açılacak haber: {article.title}
              </Text>
            </View>
          ) : (
            <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 16, lineHeight: 18 }}>
              Bir habere bağlamak için Yönetim → Haberler'de habere dokunup "Manşet + bildirim" seç ya da haber ekranındaki kalkan simgesini kullan.
            </Text>
          )}
          <Field label="Başlık" value={title} onChangeText={setTitle} maxLength={80} />
          <Field label="Metin" value={body} onChangeText={setBody} maxLength={240} multiline hint={`${body.length}/240`} />

          <Text style={{ color: colors.textSoft, fontSize: 13.5, fontWeight: '700', marginBottom: 8 }}>Önizleme</Text>
          <View style={{ backgroundColor: colors.surface, borderRadius: 18, padding: 14, flexDirection: 'row', gap: 12, marginBottom: 20 }}>
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>52</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800', fontSize: 14.5 }}>{title || 'Başlık'}</Text>
              <Text numberOfLines={3} style={{ color: colors.textSoft, fontSize: 13.5, marginTop: 2 }}>{body || 'Metin'}</Text>
            </View>
          </View>

          <Button label="Bildirimi gönder" icon="send" disabled={!valid} busy={busy} onPress={send} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
