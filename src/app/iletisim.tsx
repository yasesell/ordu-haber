import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, ListRow } from '../components/ui';
import { CONTACT } from '../lib/contact';
import { useSources } from '../lib/hooks';
import { useApp } from '../lib/store';

const mail = (subject: string) =>
  Linking.openURL(`mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`).catch(() =>
    Alert.alert('E-posta uygulaması bulunamadı', `Bize ${CONTACT.email} adresinden yazabilirsin.`),
  );
const site = (url: string) => WebBrowser.openBrowserAsync(url).catch(() => undefined);

export default function ContactScreen() {
  const { colors } = useApp();
  const { sources } = useSources();
  const Card = ({ children }: { children: React.ReactNode }) => (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>{children}</View>
  );
  const Label = ({ children }: { children: string }) => (
    <Text style={[styles.label, { color: colors.muted }]}>{children.toLocaleUpperCase('tr-TR')}</Text>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Bize ulaşın" subtitle="İletişim ve künye" />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <Card>
          <Text style={{ color: colors.textSoft, fontSize: 15, lineHeight: 22 }}>
            Soru, öneri, hata bildirimi ya da bir haberin düzeltilmesi veya kaldırılması için bize e-postayla ulaşabilirsin.
          </Text>
          <View style={[styles.emailBox, { backgroundColor: colors.accentSoft }]}>
            <Ionicons name="mail-outline" size={20} color={colors.accent} />
            <Text selectable style={{ color: colors.accent, fontSize: 16, fontWeight: '800' }}>
              {CONTACT.email}
            </Text>
          </View>
          <Button label="E-posta gönder" icon="mail-outline" onPress={() => mail('Ordu Haber')} />
        </Card>

        <Label>Künye</Label>
        <View style={[styles.card, { backgroundColor: colors.surface, paddingVertical: 2 }]}>
          <ListRow icon="business-outline" label="Yayıncı / geliştirici" value={CONTACT.publisher} />
          <ListRow icon="mail-outline" label="E-posta" value={CONTACT.email} onPress={() => mail('Ordu Haber')} />
          <ListRow icon="globe-outline" label="Web sitesi" value={CONTACT.website.replace(/^https?:\/\//, '').replace(/\/$/, '')} onPress={() => site(CONTACT.website)} />
          <ListRow icon="document-text-outline" label="İletişim formu" value="kodlune.com/iletisim" onPress={() => site(CONTACT.contactPage)} last />
        </View>

        <Label>Haber kaynakları</Label>
        <Card>
          <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 21, marginBottom: 6 }}>
            Ordu Haber kendi haberini yazmaz. Aşağıdaki yerel haber sitelerinin herkese açık RSS akışlarındaki başlık, kısa özet ve görseli gösterir. Her haberde kaynağı, varsa yazarı ve yayın tarihi yazar; haberin tamamı kaynak sitede açılır ve tüm hakları ilgili yayın kuruluşuna aittir.
          </Text>
          {sources.map((s) => (
            <ListRow key={s.id} icon="newspaper-outline" label={s.name} value={s.site_url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} onPress={() => site(s.site_url)} />
          ))}
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 10 }}>
            Kaynağının eklenmesini, çıkarılmasını ya da bir haberin kaldırılmasını istersen {CONTACT.email} adresine yaz.
          </Text>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, padding: 14, borderRadius: 18, gap: 12 },
  label: { fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, marginHorizontal: 20, marginTop: 18, marginBottom: 8 },
  emailBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14 },
});
