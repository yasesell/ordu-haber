import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Switch, View } from 'react-native';
import { EmptyState } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { useSources } from '../../lib/hooks';
import { initials, timeAgo } from '../../lib/news';
import { useApp } from '../../lib/store';

export default function SourcesScreen() {
  const { colors, hidden, toggleSource } = useApp();
  const { sources, reload } = useSources();
  const [refreshing, setRefreshing] = useState(false);

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={sources}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={
        <>
          <ScreenHeader title="Kaynaklar" subtitle="Ordu'nun yerel haber siteleri" />
          <Text style={{ color: colors.muted, fontSize: 13.5, paddingHorizontal: 16, marginBottom: 10, lineHeight: 19 }}>
            Akışta görmek istemediğin kaynağın düğmesini kapat. Kaynağa dokununca yalnızca onun haberleri açılır.
          </Text>
        </>
      }
      ListEmptyComponent={<EmptyState icon="albums-outline" title="Kaynaklar yükleniyor" />}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await reload();
            setRefreshing(false);
          }}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
      renderItem={({ item: s }) => {
        const on = !hidden.includes(s.id);
        return (
          <Pressable
            onPress={() => router.push({ pathname: '/kaynak/[id]', params: { id: s.id } })}
            style={({ pressed }) => [styles.card, { backgroundColor: pressed ? colors.surface2 : colors.surface }]}
            accessibilityLabel={s.name}
          >
            <View style={[styles.avatar, { backgroundColor: s.color, opacity: on ? 1 : 0.4 }]}>
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{initials(s.name)}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: on ? colors.text : colors.muted, fontSize: 16.5, fontWeight: '800' }}>{s.name}</Text>
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>
                {s.site_url.replace(/^https?:\/\/(www\.)?/, '')} · {s.article_count} haber
                {s.latest_at ? ` · ${timeAgo(s.latest_at)}` : ''}
              </Text>
            </View>
            <Switch
              value={on}
              onValueChange={() => toggleSource(s.id)}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#fff"
              accessibilityLabel={`${s.name} akışta göster`}
            />
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        );
      }}
      ListFooterComponent={
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', padding: 24, lineHeight: 18 }}>
          Haberler kaynakların herkese açık RSS akışlarından 15 dakikada bir alınır.{'\n'}Her haberin hakları ilgili yayın kuruluşuna aittir.
        </Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 10, padding: 14, borderRadius: 18 },
  avatar: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
