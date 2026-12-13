import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text, TextInput } from '../../components/Text';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';

export default function Members() {
  return (
    <AdminGate need="admin" title="Üyeler">
      <List />
    </AdminGate>
  );
}

function List() {
  const { colors } = useApp();
  const [items, setItems] = useState<admin.Member[] | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await admin.members());
    } catch (e) {
      Alert.alert('Yüklenemedi', errorText(e));
      setItems([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const shown = useMemo(() => {
    const t = search.trim().toLocaleLowerCase('tr-TR');
    if (!t || !items) return items ?? [];
    return items.filter((m) => `${m.email} ${m.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(t));
  }, [items, search]);

  const week = items?.filter((m) => m.created_at && Date.now() - Date.parse(m.created_at) < 7 * 86_400_000).length ?? 0;

  const act = (m: admin.Member) => {
    if (m.is_admin) {
      Alert.alert(m.email, 'Bu kişi yönetici. Yetkiyi "Yöneticiler" ekranından kaldırabilirsin.');
      return;
    }
    Alert.alert('Yönetici yapılsın mı?', `${m.email} yönetim paneline tam erişim kazanır.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Yönetici yap',
        onPress: async () => {
          try {
            await admin.addAdmin(m.email);
            setItems((l) => l?.map((x) => (x.uid === m.uid ? { ...x, is_admin: true } : x)) ?? null);
          } catch (e) {
            Alert.alert('Yapılamadı', errorText(e));
          }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Üyeler" subtitle={items ? `${items.length} üye · bu hafta ${week} yeni` : undefined} />
      <View style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="E-posta ya da ad ara"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          style={{ flex: 1, color: colors.text, fontSize: 15.5, paddingVertical: 0 }}
        />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(m) => m.uid}
        contentContainerStyle={{ paddingTop: 8 }}
        ListEmptyComponent={
          items === null ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : <EmptyState icon="people-outline" title="Üye bulunamadı" />
        }
        renderItem={({ item: m }) => (
          <Pressable onPress={() => act(m)} style={({ pressed }) => [styles.row, { borderBottomColor: colors.border }, pressed && { backgroundColor: colors.surface2 }]}>
            {m.photo ? (
              <Image source={m.photo} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, { backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ color: colors.textSoft, fontWeight: '800' }}>{(m.name ?? m.email).charAt(0).toLocaleUpperCase('tr-TR')}</Text>
              </View>
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '700', flexShrink: 1 }}>
                  {m.name ?? m.email}
                </Text>
                {m.is_admin ? <Ionicons name="shield-checkmark" size={14} color={colors.accent} /> : null}
              </View>
              {m.name ? (
                <Text numberOfLines={1} style={{ color: colors.textSoft, fontSize: 13 }}>
                  {m.email}
                </Text>
              ) : null}
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {m.created_at ? `Katıldı ${timeAgo(m.created_at)}` : ''}
                {m.last_login ? ` · son giriş ${timeAgo(m.last_login)}` : ''}
              </Text>
            </View>
          </Pressable>
        )}
        ListFooterComponent={<View style={{ height: 30 }} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, height: 44, borderRadius: 22, paddingHorizontal: 14, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 40, height: 40, borderRadius: 20 },
});
