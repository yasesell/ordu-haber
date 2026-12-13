import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, Card, Field, SectionLabel } from '../../components/ui';
import * as admin from '../../lib/admin';
import { useApp } from '../../lib/store';
import { errorText } from '../../lib/firebase';

export default function AdminUsers() {
  return (
    <AdminGate title="Yöneticiler">
      <Admins />
    </AdminGate>
  );
}

function Admins() {
  const { colors, account } = useApp();
  const [list, setList] = useState<admin.AdminUser[] | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await admin.users());
    } catch (e) {
      Alert.alert('Yüklenemedi', errorText(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const add = async () => {
    setBusy(true);
    try {
      const r = await admin.addAdmin(email.trim());
      Alert.alert(
        r === 'added' ? 'Yönetici eklendi' : 'Davet kaydedildi',
        r === 'added'
          ? `${email.trim()} artık yönetici. Uygulamayı yeniden açınca Yönetim bölümünü görür.`
          : `${email.trim()} ile henüz giriş yapılmamış. Bu Google hesabıyla ilk giriş yapıldığında otomatik olarak yönetici olur.`,
      );
      setEmail('');
      load();
    } catch (e) {
      Alert.alert('Eklenemedi', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = (u: admin.AdminUser) =>
    Alert.alert(u.pending ? 'Davet silinsin mi?' : 'Yetki kaldırılsın mı?', u.email, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          try {
            await admin.removeAdmin(u);
            load();
          } catch (e) {
            Alert.alert('Kaldırılamadı', errorText(e));
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Yöneticiler" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <SectionLabel>Yetkililer</SectionLabel>
          <Card>
            {list === null ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={colors.accent} />
            ) : (
              list.map((u, i) => {
                const me = u.user_id === account?.id;
                return (
                  <View key={u.user_id ?? u.email} style={[styles.row, i < list.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
                    <View style={[styles.avatar, { backgroundColor: u.pending ? colors.surface2 : colors.accentSoft }]}>
                      <Ionicons name={u.pending ? 'hourglass-outline' : 'shield-checkmark'} size={18} color={u.pending ? colors.muted : colors.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
                        {u.name ?? u.email}
                        {me ? ' (sen)' : ''}
                      </Text>
                      <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12.5 }}>
                        {u.pending ? 'İlk girişte yönetici olacak' : u.email}
                      </Text>
                    </View>
                    {!me && (
                      <Pressable onPress={() => remove(u)} hitSlop={8} accessibilityLabel={`${u.email} kaldır`}>
                        <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
                      </Pressable>
                    )}
                  </View>
                );
              })
            )}
          </Card>

          <SectionLabel>Yönetici ekle</SectionLabel>
          <View style={{ marginHorizontal: 16 }}>
            <Field
              label="E-posta"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="ornek@mail.com"
              hint="Kişinin Google hesabının e-postası. Kaynakları ve haberleri yönetebilir, bildirim gönderebilir, başka yönetici ekleyebilir."
            />
            <Button label="Yönetici yap" icon="person-add-outline" disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} busy={busy} onPress={add} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
