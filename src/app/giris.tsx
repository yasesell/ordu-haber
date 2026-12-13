import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Field } from '../components/ui';
import { useApp } from '../lib/store';
import { errorText, supabase } from '../lib/supabase';

type Step = 'email' | 'code' | 'name';

export default function LoginScreen() {
  const { colors, account, updateName, refreshAccount } = useApp();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // E-postadaki bağlantıya dokunulup giriş tamamlanırsa bu ekranda bekletme
  useEffect(() => {
    // Kodla girişte (busy) yönlendirmeyi verify() yapar; burada yalnızca bağlantıyla giriş kapatılır
    if (account && step !== 'name' && !busy) {
      if (router.canGoBack()) router.back();
      else router.replace('/ayarlar');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id]);

  const mail = email.trim().toLowerCase();
  const emailOk = /^\S+@\S+\.\S+$/.test(mail);
  const done = () => (router.canGoBack() ? router.back() : router.replace('/ayarlar'));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const { error: e } = await supabase.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: true, emailRedirectTo: 'orduhaber://giris' } });
      if (e) throw e;
      setStep('code');
      setCode('');
      setCooldown(60);
    });

  const verify = () =>
    run(async () => {
      const { data, error: e } = await supabase.auth.verifyOtp({ email: mail, token: code.trim(), type: 'email' });
      if (e) throw e;
      if (!data.session) throw new Error('Giriş yapılamadı');
      const { data: p } = await supabase.from('profiles').select('name').eq('id', data.session.user.id).maybeSingle();
      await refreshAccount().catch(() => undefined);
      // Yeni üyenin adı e-postanın baş kısmıdır; gerçek adını soralım
      if (!p?.name || p.name === mail.split('@')[0] || p.name === 'Ordulu') {
        setStep('name');
      } else {
        done();
      }
    });

  const saveName = () =>
    run(async () => {
      await updateName(name.trim());
      done();
    });

  const heading = { email: "Ordu Haber'e giriş", code: 'Kodu gir', name: 'Seni nasıl çağıralım?' }[step];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 8 }} keyboardShouldPersistTaps="handled">
          <View style={{ width: 68, height: 68, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
            <Ionicons name={step === 'name' ? 'person-outline' : step === 'code' ? 'keypad-outline' : 'mail-outline'} size={32} color={colors.accent} />
          </View>
          <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.4 }}>{heading}</Text>

          {step === 'email' && (
            <>
              <Text style={{ color: colors.textSoft, fontSize: 15.5, lineHeight: 22, marginTop: 8, marginBottom: 26 }}>
                E-posta adresini yaz, 6 haneli bir giriş kodu gönderelim. Şifre yok. Giriş yapınca kaydettiğin haberler tüm cihazlarında görünür.
              </Text>
              <Field
                label="E-posta"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder="ornek@mail.com"
                returnKeyType="send"
                onSubmitEditing={() => emailOk && !busy && sendCode()}
              />
              <Button label="Kod gönder" icon="send" disabled={!emailOk} busy={busy} onPress={sendCode} />
            </>
          )}

          {step === 'code' && (
            <>
              <Text style={{ color: colors.textSoft, fontSize: 15.5, lineHeight: 22, marginTop: 8, marginBottom: 26 }}>
                {mail} adresine gelen 6 haneli kodu yaz ya da e-postadaki bağlantıya bu telefonda dokun. Birkaç dakikada gelmezse spam klasörüne bak.
              </Text>
              <Field
                label="Giriş kodu"
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                placeholder="••••••"
                maxLength={6}
                style={{ fontSize: 22, letterSpacing: 8, fontWeight: '700' }}
                onSubmitEditing={() => code.length === 6 && !busy && verify()}
              />
              <Button label="Giriş yap" icon="log-in-outline" disabled={code.length !== 6} busy={busy} onPress={verify} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 }}>
                <Pressable onPress={() => { setStep('email'); setError(''); }} hitSlop={8}>
                  <Text style={{ color: colors.textSoft, fontWeight: '600' }}>E-postayı değiştir</Text>
                </Pressable>
                <Pressable disabled={cooldown > 0 || busy} onPress={sendCode} hitSlop={8}>
                  <Text style={{ color: cooldown ? colors.muted : colors.accent, fontWeight: '700' }}>
                    {cooldown ? `Tekrar gönder (${cooldown})` : 'Tekrar gönder'}
                  </Text>
                </Pressable>
              </View>
            </>
          )}

          {step === 'name' && (
            <>
              <Text style={{ color: colors.textSoft, fontSize: 15.5, lineHeight: 22, marginTop: 8, marginBottom: 26 }}>
                Hesabında bu ad görünür. Sonra Ayarlar'dan değiştirebilirsin.
              </Text>
              <Field label="Ad soyad" value={name} onChangeText={setName} placeholder={account?.name ?? 'Adın'} autoCapitalize="words" autoComplete="name" />
              <Button label="Devam" icon="checkmark" disabled={name.trim().length < 2} busy={busy} onPress={saveName} />
              <Pressable onPress={done} style={{ marginTop: 20, alignSelf: 'center' }} hitSlop={8}>
                <Text style={{ color: colors.textSoft, fontWeight: '600' }}>Şimdilik geç</Text>
              </Pressable>
            </>
          )}

          {!!error && <Text style={{ color: '#E53935', marginTop: 16, fontSize: 15, lineHeight: 21 }}>{error}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
