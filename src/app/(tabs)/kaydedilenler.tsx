import React from 'react';
import { FlatList } from 'react-native';
import { EmptyState, RowCard } from '../../components/cards';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useSources } from '../../lib/hooks';
import { useApp } from '../../lib/store';

export default function BookmarksScreen() {
  const { colors, bookmarks } = useApp();
  const { map } = useSources();
  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={bookmarks}
      keyExtractor={(a) => a.id}
      ListHeaderComponent={
        <ScreenHeader title="Kaydedilenler" subtitle={bookmarks.length ? `${bookmarks.length} haber, internetsiz de okunabilir` : undefined} />
      }
      renderItem={({ item }) => <RowCard a={item} source={map[item.source_id]} />}
      ListEmptyComponent={
        <EmptyState icon="bookmark-outline" title="Henüz kaydettiğin haber yok" text="Bir haberi okurken yer imi simgesine dokun, buraya eklensin." />
      }
    />
  );
}
