import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { AdminGate } from '../../components/AdminGate';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import * as admin from '../../lib/admin';
import { errorText } from '../../lib/firebase';
import { timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';

export default function History() {
  return (
    <AdminGate title="Bildirim geçmişi">
      <List />
    </AdminGate>
  );
}

function List() {
  const { colors } = useApp();
  const [items, setItems] = useState<admin.SentNotification[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await admin.notifications());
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

  const auto = items?.filter((n) => n.auto).length ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Bildirim geçmişi" subtitle={items ? `Son ${items.length} bildirim · ${auto} otomatik` : undefined} />
      <FlatList
        data={items ?? []}
        keyExtractor={(n) => n.id}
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
            <EmptyState icon="notifications-off-outline" title="Henüz bildirim gönderilmedi" />
          )
        }
        renderItem={({ item: n }) => (
          <Pressable
            disabled={!n.article_id}
            onPress={() => n.article_id && router.push({ pathname: '/haber/[id]', params: { id: n.article_id } })}
            style={({ pressed }) => [styles.row, { borderBottomColor: colors.border }, pressed && { backgroundColor: colors.surface2 }]}
          >
            <View style={[styles.icon, { backgroundColor: n.auto ? `${colors.accent}22` : colors.surface2 }]}>
              <Ionicons name={n.auto ? 'flash' : 'person'} size={17} color={n.auto ? colors.accent : colors.textSoft} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12 }}>
                {n.sent_at ? timeAgo(n.sent_at) : '—'} · {n.auto ? `otomatik${n.reason ? ` (${n.reason})` : ''}` : n.sent_by ?? 'elle'}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
                {n.title}
              </Text>
              <Text numberOfLines={2} style={{ color: colors.textSoft, fontSize: 14, lineHeight: 19 }}>
                {n.body}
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
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
});
