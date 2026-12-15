import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Platform, ScrollView, TextInput, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button } from '../components/ui';
import { errorText } from '../lib/firebase';
import { useApp } from '../lib/store';

export default function LoginScreen() {
  const { colors, account, signInWithGoogle, signInWithApple, signInWithEmail, isDark: dark } = useApp();
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [appleOk, setAppleOk] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleOk).catch(() => undefined);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const done = () => (router.canGoBack() ? router.back() : router.replace('/ayarlar'));

  // Giriş tamamlanınca ekranı kapat
  useEffect(() => {
    if (account) done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id]);

  const signIn = async (how: 'google' | 'apple' | 'email' = 'google') => {
    setBusy(true);
    setError('');
    try {
      await (how === 'apple' ? signInWithApple() : how === 'email' ? signInWithEmail(email, password) : signInWithGoogle());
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
          {`${appleOk ? 'Apple veya Google' : 'Google'} hesabınla tek dokunuşta gir. Kaydettiğin haberler hesabına yazılır, telefon değişse de kaybolmaz.`}
        </Text>
        {[
          ['bookmark-outline', 'Kaydedilenler tüm cihazlarında'],
          ['shield-checkmark-outline', appleOk ? 'Şifre yok, güvenli giriş' : 'Şifre yok, Google hesabınla güvenli giriş'],
          ['trash-outline', 'Hesabını istediğin an Ayarlar\'dan silebilirsin'],
        ].map(([icon, text]) => (
          <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.accent} />
            <Text style={{ color: colors.text, fontSize: 15, flex: 1 }}>{text}</Text>
          </View>
        ))}
        {appleOk && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={14}
            style={{ height: 52, marginTop: 18, opacity: busy ? 0.6 : 1 }}
            onPress={() => !busy && signIn('apple')}
          />
        )}
        <Button label="Google ile giriş yap" icon="logo-google" busy={busy} onPress={() => signIn('google')} style={{ marginTop: appleOk ? 12 : 18 }} />
        {/* Ekip ve Google Play inceleme hesapları için; kayıt olma yok, hesaplar yönetimde açılır */}
        {showEmail ? (
          <View style={{ marginTop: 20, gap: 10 }}>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="E-posta"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              accessibilityLabel="E-posta"
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, color: colors.text, fontSize: 16, backgroundColor: colors.surface }}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Şifre"
              placeholderTextColor={colors.muted}
              secureTextEntry
              textContentType="password"
              accessibilityLabel="Şifre"
              onSubmitEditing={() => email && password && signIn('email')}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, color: colors.text, fontSize: 16, backgroundColor: colors.surface }}
            />
            <Button label="E-posta ile giriş yap" icon="mail-outline" variant="secondary" busy={busy} disabled={!email || !password} onPress={() => signIn('email')} />
          </View>
        ) : (
          <Pressable onPress={() => setShowEmail(true)} accessibilityRole="button" style={{ alignSelf: 'center', padding: 12, marginTop: 8 }}>
            <Text style={{ color: colors.textSoft, fontSize: 14, fontWeight: '600' }}>E-posta ile giriş (ekip hesapları)</Text>
          </Pressable>
        )}
        {!!error && <Text style={{ color: '#E53935', marginTop: 16, fontSize: 15, lineHeight: 21 }}>{error}</Text>}
        <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 18, marginTop: 24, textAlign: 'center' }}>
          Giriş yaparak hesabının adı ve e-posta adresinin Ordu Haber hesabı için kullanılmasını kabul edersin. Ayrıntılar gizlilik politikasında.
        </Text>
      </ScrollView>
    </View>
  );
}
