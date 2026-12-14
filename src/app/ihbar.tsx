import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Field } from '../components/ui';
import { DISTRICT_LIST } from '../lib/districts';
import { call, errorText } from '../lib/firebase';
import { track } from '../lib/track';
import { useApp } from '../lib/store';

/** Okur haber ihbarı: editörler inceler, uygun bulunursa "Okur haberi" olarak yayımlanır */
export default function TipScreen() {
  const { colors, account, ilce: myIlce } = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [ilce, setIlce] = useState<string | null>(myIlce);
  const [photo, setPhoto] = useState<{ uri: string; base64: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScreenHeader back title="Haber ihbarı" />
        <View style={{ padding: 24, gap: 14 }}>
          <Text style={{ color: colors.textSoft, fontSize: 15.5, lineHeight: 22 }}>
            Gördüğün bir olayı, mahallendeki bir sorunu ya da bir duyuruyu bize iletebilirsin. Kötüye kullanımı önlemek için ihbar göndermeden önce Google ile giriş yapmalısın.
          </Text>
          <Button label="Giriş yap" icon="log-in-outline" onPress={() => router.push('/giris')} />
        </View>
      </View>
    );
  }

  const pick = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('İzin gerekli', camera ? 'Fotoğraf çekmek için kamera izni ver.' : 'Fotoğraf seçmek için galeri izni ver.');
      return;
    }
    const r = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (r.canceled || !r.assets[0]) return;
    // Sunucuya küçük gönderilir: en fazla 1280 px, JPEG %70 (~150–400 KB)
    const small = await manipulateAsync(r.assets[0].uri, [{ resize: { width: 1280 } }], { compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (!small.base64) return;
    if (small.base64.length > 800_000) {
      Alert.alert('Fotoğraf çok büyük', 'Daha küçük bir fotoğraf seç.');
      return;
    }
    setPhoto({ uri: small.uri, base64: small.base64 });
  };

  const valid = title.trim().length >= 8 && body.trim().length >= 30 && consent;

  const send = async () => {
    setBusy(true);
    try {
      await call('submitTip', { title, body, ilce, photo: photo?.base64 ?? null, consent }, 90_000);
      track.tipSent(!!photo);
      Alert.alert('Teşekkürler', 'İhbarın editörlerimize ulaştı. Doğrulanıp uygun bulunursa "Okur haberi" olarak yayımlanır.', [{ text: 'Tamam', onPress: () => router.back() }]);
    } catch (e) {
      Alert.alert('Gönderilemedi', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Haber ihbarı" subtitle="Editörler inceledikten sonra yayımlanır" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          <Field label="Başlık" value={title} onChangeText={setTitle} maxLength={120} placeholder="Ne oldu? (ör. Fatsa sahil yolunda çökme)" />
          <Field
            label="Ayrıntı"
            value={body}
            onChangeText={setBody}
            maxLength={2000}
            multiline
            placeholder="Nerede, ne zaman, ne gördün? Kişisel bilgi (ad, plaka, telefon) yazma."
            hint={`${body.length}/2000 · en az 30 karakter`}
          />

          <Text style={{ color: colors.textSoft, fontSize: 13.5, fontWeight: '700', marginBottom: 8 }}>İlçe</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
            {DISTRICT_LIST.map((d) => {
              const on = d.id === ilce;
              return (
                <Pressable key={d.id} onPress={() => setIlce(on ? null : d.id)} style={[styles.chip, { backgroundColor: on ? colors.accent : colors.surface, borderColor: on ? colors.accent : colors.border }]}>
                  <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '700', fontSize: 13.5 }}>{d.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={{ color: colors.textSoft, fontSize: 13.5, fontWeight: '700', marginBottom: 8 }}>Fotoğraf (isteğe bağlı)</Text>
          {photo ? (
            <View style={{ marginBottom: 16 }}>
              <Image source={photo.uri} style={styles.photo} contentFit="cover" />
              <Button label="Fotoğrafı kaldır" icon="trash-outline" variant="secondary" onPress={() => setPhoto(null)} style={{ marginTop: 8 }} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              <Button label="Çek" icon="camera-outline" variant="secondary" onPress={() => pick(true)} style={{ flex: 1 }} />
              <Button label="Galeriden" icon="images-outline" variant="secondary" onPress={() => pick(false)} style={{ flex: 1 }} />
            </View>
          )}

          <View style={[styles.consent, { backgroundColor: colors.surface }]}>
            <Switch value={consent} onValueChange={setConsent} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" />
            <Text style={{ flex: 1, color: colors.textSoft, fontSize: 13, lineHeight: 18 }}>
              Bilgilerin doğru olduğunu, fotoğrafın bana ait olduğunu ve editörlerin düzenleyerek "Okur haberi" olarak yayımlayabileceğini kabul ediyorum. Adım yayımlanmaz.
            </Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 12, marginVertical: 10, lineHeight: 17 }}>
            <Ionicons name="information-circle-outline" size={12} /> Acil durumlarda önce 112’yi ara. Günde en fazla 3 ihbar gönderebilirsin.
          </Text>
          <Button label="İhbarı gönder" icon="send" disabled={!valid} busy={busy} onPress={send} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14 },
  consent: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: 14 },
});
