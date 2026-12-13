import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button } from '../components/ui';
import { errorText } from '../lib/firebase';
import { useApp } from '../lib/store';

export default function LoginScreen() {
  const { colors, account, signInWithGoogle } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const done = () => (router.canGoBack() ? router.back() : router.replace('/ayarlar'));

  // Giriş tamamlanınca ekranı kapat
  useEffect(() => {
    if (account) done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id]);

  const signIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="" />
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 8 }}>
        <View style={{ width: 68, height: 68, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
          <Ionicons name="person-circle-outline" size={36} color={colors.accent} />
        </View>
        <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.4 }}>Ordu Haber'e giriş</Text>
        <Text style={{ color: colors.textSoft, fontSize: 15.5, lineHeight: 22, marginTop: 8, marginBottom: 28 }}>
          Google hesabınla tek dokunuşta gir. Kaydettiğin haberler hesabına yazılır, telefon değişse de kaybolmaz.
        </Text>
        {[
          ['bookmark-outline', 'Kaydedilenler tüm cihazlarında'],
          ['shield-checkmark-outline', 'Şifre yok, Google hesabınla güvenli giriş'],
          ['trash-outline', 'Hesabını istediğin an Ayarlar\'dan silebilirsin'],
        ].map(([icon, text]) => (
          <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.accent} />
            <Text style={{ color: colors.text, fontSize: 15, flex: 1 }}>{text}</Text>
          </View>
        ))}
        <Button label="Google ile giriş yap" icon="logo-google" busy={busy} onPress={signIn} style={{ marginTop: 18 }} />
        {!!error && <Text style={{ color: '#E53935', marginTop: 16, fontSize: 15, lineHeight: 21 }}>{error}</Text>}
        <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 18, marginTop: 24, textAlign: 'center' }}>
          Giriş yaparak Google hesabının adı ve e-posta adresinin Ordu Haber hesabı için kullanılmasını kabul edersin. Ayrıntılar gizlilik politikasında.
        </Text>
      </ScrollView>
    </View>
  );
}
