import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';

const ACTIONS: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  'article.hide': { label: 'Haberi gizledi', icon: 'eye-off-outline' },
  'article.show': { label: 'Haberi yeniden gösterdi', icon: 'eye-outline' },
  'article.pin': { label: 'Manşete sabitledi', icon: 'pin' },
  'article.pin+notify': { label: 'Manşet + bildirim', icon: 'megaphone-outline' },
  'article.unpin': { label: 'Manşetten kaldırdı', icon: 'pin-outline' },
  'article.edit': { label: 'Haberi düzenledi', icon: 'create-outline' },
  'notify.send': { label: 'Bildirim gönderdi', icon: 'send-outline' },
  'notify.settings': { label: 'Otomatik bildirim ayarı', icon: 'flash-outline' },
  'source.add': { label: 'Kaynak ekledi', icon: 'add-circle-outline' },
  'source.edit': { label: 'Kaynağı düzenledi', icon: 'albums-outline' },
  'source.on': { label: 'Kaynağı açtı', icon: 'play-outline' },
  'source.off': { label: 'Kaynağı kapattı', icon: 'pause-outline' },
  'source.delete': { label: 'Kaynağı sildi', icon: 'trash-outline' },
  'admin.add': { label: 'Yönetici ekledi', icon: 'person-add-outline' },
  'admin.invite': { label: 'Yönetici davet etti', icon: 'mail-outline' },
  'admin.remove': { label: 'Yetki kaldırdı', icon: 'person-remove-outline' },
  'admin.role': { label: 'Rol değiştirdi', icon: 'shield-half-outline' },
};

/** Kaydın ayrıntısından kısa, okunur bir satır */
function describe(e: admin.AuditEntry): string {
  const d = e.detail as Record<string, unknown>;
  if (typeof d.title === 'string') return d.title;
  if (typeof d.name === 'string') return `${d.name}${e.target ? ` (${e.target})` : ''}`;
  if (typeof d.email === 'string') return `${d.email}${d.role ? ` · ${d.role === 'editor' ? 'editör' : 'yönetici'}` : ''}`;
  if (d.after && typeof d.after === 'object') {
    const a = d.after as Record<string, string>;
    return [a.title && `Başlık: ${a.title}`, a.category && `Kategori: ${a.category}`].filter(Boolean).join(' · ');
  }
  if (typeof d.role === 'string') return `${e.target ?? ''} → ${d.role === 'editor' ? 'editör' : 'yönetici'}`;
  return e.target ?? '';
}

export default function AuditScreen() {
  return (
    <AdminGate need="admin" title="İşlem kaydı">
      <List />
    </AdminGate>
  );
}

function List() {
  const { colors } = useApp();
  const [items, setItems] = useState<admin.AuditEntry[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await admin.auditLog());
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

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="İşlem kaydı" subtitle="Yöneticilerin son 150 işlemi" />
      <FlatList
        data={items ?? []}
        keyExtractor={(e) => e.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        }
        ListEmptyComponent={
          items === null ? (
            <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
          ) : (
            <EmptyState icon="list-outline" title="Henüz kayıt yok" text="Haber gizleme, kaynak değişikliği, bildirim gibi işlemler burada görünür." />
          )
        }
        renderItem={({ item: e }) => {
          const a = ACTIONS[e.action] ?? { label: e.action, icon: 'ellipse-outline' as const };
          return (
            <View style={[styles.row, { borderBottomColor: colors.border }]}>
              <View style={[styles.icon, { backgroundColor: colors.surface2 }]}>
                <Ionicons name={a.icon} size={17} color={colors.accent} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '700' }}>{a.label}</Text>
                {describe(e) ? (
                  <Text numberOfLines={2} style={{ color: colors.textSoft, fontSize: 13.5, lineHeight: 18 }}>
                    {describe(e)}
                  </Text>
                ) : null}
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {e.email ?? 'bilinmiyor'} · {e.at ? timeAgo(e.at) : '—'}
                </Text>
              </View>
            </View>
          );
        }}
        ListFooterComponent={<View style={{ height: 30 }} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
});
