import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { useApp, type ThemeMode } from '../../lib/store';

const THEMES: { id: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'system', label: 'Sistem', icon: 'phone-portrait-outline' },
  { id: 'light', label: 'Açık', icon: 'sunny-outline' },
  { id: 'dark', label: 'Koyu', icon: 'moon-outline' },
];

export default function SettingsScreen() {
  const { colors, theme, setTheme, textScale, setTextScale, read, clearRead, bookmarks } = useApp();

  const Card = ({ children }: { children: React.ReactNode }) => (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>{children}</View>
  );
  const Label = ({ children }: { children: string }) => (
    <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, marginHorizontal: 20, marginTop: 18, marginBottom: 8 }}>
      {children.toLocaleUpperCase('tr-TR')}
    </Text>
  );

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <ScreenHeader title="Ayarlar" />

      <Label>Görünüm</Label>
      <Card>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {THEMES.map((t) => {
            const on = theme === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setTheme(t.id)}
                style={[styles.seg, { backgroundColor: on ? colors.accent : colors.surface2 }]}
                accessibilityState={{ selected: on }}
              >
                <Ionicons name={t.icon} size={18} color={on ? '#fff' : colors.textSoft} />
                <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 13.5 }}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Label>Yazı boyutu</Label>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => setTextScale(Math.round((textScale - 0.1) * 10) / 10)} style={[styles.round, { backgroundColor: colors.surface2 }]} accessibilityLabel="Yazıyı küçült">
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>A−</Text>
          </Pressable>
          <Text style={{ flex: 1, color: colors.text, fontSize: 17 * textScale, fontWeight: '700', textAlign: 'center' }}>
            Ordu'da bugün
          </Text>
          <Pressable onPress={() => setTextScale(Math.round((textScale + 0.1) * 10) / 10)} style={[styles.round, { backgroundColor: colors.surface2 }]} accessibilityLabel="Yazıyı büyüt">
            <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800' }}>A+</Text>
          </Pressable>
        </View>
      </Card>

      <Label>Okuma</Label>
      <Card>
        <Row icon="bookmark-outline" text="Kaydedilen haber" value={String(bookmarks.length)} />
        <View style={[styles.sep, { backgroundColor: colors.border }]} />
        <Pressable
          onPress={() =>
            Alert.alert('Okundu işaretleri silinsin mi?', 'Okuduğun haberler yeniden okunmamış görünür.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: clearRead },
            ])
          }
        >
          <Row icon="checkmark-done-outline" text="Okundu işaretlerini temizle" value={String(read.length)} />
        </Pressable>
      </Card>

      <Label>Hakkında</Label>
      <Card>
        <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 21 }}>
          Ordu Haber, Ordu'nun yerel haber sitelerinin herkese açık RSS akışlarını tek yerde toplar. Haberin tamamı ve tüm hakları ilgili yayın kuruluşuna aittir; her haberden kaynağına gidebilirsin.
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 10 }}>Sürüm {Constants.expoConfig?.version ?? '1.0.0'}</Text>
      </Card>
    </ScrollView>
  );

  function Row({ icon, text, value }: { icon: keyof typeof Ionicons.glyphMap; text: string; value?: string }) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
        <Ionicons name={icon} size={20} color={colors.accent} />
        <Text style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' }}>{text}</Text>
        {value ? <Text style={{ color: colors.muted, fontSize: 14 }}>{value}</Text> : null}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, padding: 14, borderRadius: 18 },
  seg: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 12 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
});
