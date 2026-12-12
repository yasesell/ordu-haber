import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl } from 'react-native';
import { EmptyState, HeroCard, RowCard } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useFeed, useSources } from '../../lib/hooks';
import { useApp } from '../../lib/store';

export default function SourceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useApp();
  const { map } = useSources();
  const s = map[id ?? ''];
  const feed = useFeed({ sourceId: id });
  const [first, ...rest] = feed.items;

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={rest}
      keyExtractor={(a) => a.id}
      ListHeaderComponent={
        <>
          <ScreenHeader
            back
            title={s?.name ?? 'Kaynak'}
            subtitle={s ? s.site_url.replace(/^https?:\/\/(www\.)?/, '') : undefined}
            right={
              s ? (
                <Pressable onPress={() => WebBrowser.openBrowserAsync(s.site_url).catch(() => undefined)} accessibilityLabel="Siteyi aç" hitSlop={8}>
                  <Ionicons name="globe-outline" size={23} color={colors.text} />
                </Pressable>
              ) : null
            }
          />
          {first && <HeroCard a={first} source={s} />}
        </>
      }
      renderItem={({ item }) => <RowCard a={item} source={s} />}
      ListEmptyComponent={
        feed.loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
        ) : first ? undefined : (
          <EmptyState icon="newspaper-outline" title="Bu kaynakta haber yok" text={feed.error ?? undefined} />
        )
      }
      onEndReached={feed.loadMore}
      onEndReachedThreshold={0.6}
      ListFooterComponent={feed.loadingMore ? <ActivityIndicator style={{ marginVertical: 20 }} color={colors.accent} /> : undefined}
      refreshControl={<RefreshControl refreshing={feed.refreshing} onRefresh={feed.refresh} tintColor={colors.accent} colors={[colors.accent]} />}
    />
  );
}
