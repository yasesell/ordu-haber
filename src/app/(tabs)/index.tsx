import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, HeroCard, MiniCard, RowCard } from '../../components/cards';
import { Text } from '../../components/Text';
import { useFeed, useSources } from '../../lib/hooks';
import { track } from '../../lib/track';
import { FEED_TABS, initials, todayLabel } from '../../lib/news';
import { DISTRICTS, DISTRICT_LIST } from '../../lib/districts';
import { groupSimilar } from '../../lib/similar';
import { TodayStrip } from '../../components/TodayStrip';
import { admobOn, FEED_AD_EVERY, FeedAd } from '../../lib/ads';
import { HouseAd } from '../../components/HouseAd';
import { rank } from '../../lib/foryou';
import { useApp } from '../../lib/store';
import { SourceLogo } from '../../components/SourceLogo';

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const { colors, hidden, ready, ilce, setIlce, personalize, interests, read } = useApp();
  const [category, setCategory] = useState('Tümü');
  const [picking, setPicking] = useState(false);
  const { sources, map, reload: reloadSources } = useSources();
  // "Türkiye" sekmesi ilçeden bağımsızdır (ulusal haberler)
  const district = category === 'Türkiye' ? null : ilce;
  const feed = useFeed({ category, hidden, enabled: ready, withPinned: category === 'Tümü' && !district, ilce: district });

  // İlk 6 haber: 1 manşet + 5'li yan şerit; geri kalanı liste
  // Aynı olayı anlatan haberler tek kartta (diğer kaynaklar haber sayfasında listelenir)
  // "Senin için": yalnızca Tümü sekmesinde, cihazdaki okuma ilgilerine göre hafifçe yeniden sıralanır
  const forYou = personalize && category === 'Tümü';
  const items = useMemo(
    () => groupSimilar(forYou ? rank(feed.items, interests, new Set(read)) : feed.items),
    // İlgiler her okumada değişir; liste yalnızca yeni haber yüklenince yeniden sıralansın (kart zıplamasın)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feed.items, forYou],
  );
  const split = items.length >= 9;
  const hero = items[0];
  const rail = split ? items.slice(1, 6) : [];
  const rows = useMemo(() => items.slice(split ? 6 : 1), [items, split]);
  const visibleSources = sources.filter((s) => !hidden.includes(s.id));

  const header = (
    <View>
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <View style={{ flex: 1, minWidth: 0, marginRight: 4 }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>{todayLabel()}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <View style={styles.logo}>
              <Image source={require('../../../assets/logo-badge.png')} style={{ width: 32, height: 32 }} contentFit="contain" />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.15} style={{ flexShrink: 1, color: colors.text, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.5, includeFontPadding: false, textAlignVertical: 'center' }}>Ordu Haber</Text>
          </View>
        </View>
        <Pressable
          onPress={() => setPicking(true)}
          style={[styles.districtBtn, { backgroundColor: ilce ? colors.accent : colors.surface }]}
          accessibilityLabel={`İlçe seç, şu an ${ilce ? DISTRICTS[ilce] : 'tüm Ordu'}`}
          hitSlop={6}
        >
          <Ionicons name="location" size={15} color={ilce ? '#fff' : colors.accent} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color: ilce ? '#fff' : colors.text, fontSize: 13.5, fontWeight: '800', maxWidth: 92 }}>
            {ilce ? DISTRICTS[ilce] : 'Tüm Ordu'}
          </Text>
          <Ionicons name="chevron-down" size={14} color={ilce ? '#fff' : colors.muted} />
        </Pressable>
        <Pressable onPress={() => router.push('/ara')} style={[styles.iconBtn, { backgroundColor: colors.surface }]} accessibilityLabel="Ara" hitSlop={8}>
          <Ionicons name="search" size={21} color={colors.text} />
        </Pressable>
      </View>

      {visibleSources.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceStrip}>
          {visibleSources.map((s) => (
            <Pressable key={s.id} onPress={() => router.push({ pathname: '/kaynak/[id]', params: { id: s.id } })} style={styles.sourceItem} accessibilityLabel={s.name}>
              <SourceLogo source={s} size={54} border={colors.bg} />
              <Text numberOfLines={1} style={{ color: colors.textSoft, fontSize: 11.5, fontWeight: '600', maxWidth: 72, textAlign: 'center' }}>
                {s.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {category !== 'Türkiye' && <TodayStrip />}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {FEED_TABS.map((c) => {
          const on = c === category;
          return (
            <Pressable
              key={c}
              onPress={() => (setCategory(c), track.filter('sekme', c))}
              style={[styles.chip, { backgroundColor: on ? colors.text : colors.surface, borderColor: on ? colors.text : colors.border }]}
              accessibilityState={{ selected: on }}
            >
              <Text style={{ color: on ? colors.bg : colors.textSoft, fontSize: 13.5, fontWeight: '700' }}>{c}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {hero && <HeroCard a={hero} source={map[hero.source_id]} />}

      {rail.length > 0 && (
        <View style={{ marginTop: 14 }}>
          <Text style={[styles.section, { color: colors.text }]}>Öne çıkanlar</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 4 }}>
            {rail.map((a) => (
              <MiniCard key={a.id} a={a} source={map[a.source_id]} />
            ))}
          </ScrollView>
        </View>
      )}

      {rows.length > 0 && <Text style={[styles.section, { color: colors.text, marginTop: 20 }]}>Son haberler</Text>}
    </View>
  );

  const picker = (
    <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
      <Pressable style={styles.backdrop} onPress={() => setPicking(false)} />
      <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + 16 }]}>
        <View style={[styles.grip, { backgroundColor: colors.border }]} />
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 4 }}>İlçem</Text>
        <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>Seçtiğin ilçenin haberleri akışta gösterilir. Seçimin hatırlanır.</Text>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.districtGrid}>
          {[{ id: null as string | null, name: 'Tüm Ordu' }, ...DISTRICT_LIST].map((d) => {
            const on = d.id === ilce;
            return (
              <Pressable
                key={d.id ?? 'tum'}
                onPress={() => {
                  setIlce(d.id);
                  track.filter('ilce', d.id ?? 'tum');
                  setPicking(false);
                }}
                style={[styles.districtChip, { backgroundColor: on ? colors.accent : colors.bg, borderColor: on ? colors.accent : colors.border }]}
                accessibilityState={{ selected: on }}
              >
                <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '700', fontSize: 14 }}>{d.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );

  return (
    <>
    {picker}
    <FlatList
      style={{ flex: 1, backgroundColor: colors.bg }}
      data={rows}
      keyExtractor={(a) => a.id}
      renderItem={({ item, index }) => (
        <>
          <RowCard a={item} source={map[item.source_id]} />
          {(index + 1) % FEED_AD_EVERY === 0 &&
            ((index + 1) / FEED_AD_EVERY) % 2 === 1 ? (
            <HouseAd where="akis" slot={(index + 1) / FEED_AD_EVERY} fallback={admobOn() ? <FeedAd /> : null} />
          ) : (index + 1) % FEED_AD_EVERY === 0 ? (
            admobOn() ? <FeedAd /> : <HouseAd where="akis" slot={(index + 1) / FEED_AD_EVERY} />
          ) : null}
        </>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={
        feed.loading ? (
          <ActivityIndicator style={{ marginTop: 60 }} color={colors.accent} />
        ) : hero ? undefined : feed.error ? (
          <EmptyState icon="cloud-offline-outline" title="Haberler yüklenemedi" text={feed.error} />
        ) : (
          <EmptyState
            icon="newspaper-outline"
            title={district ? `${DISTRICTS[district]} için bu kategoride haber yok` : 'Bu kategoride haber yok'}
            text={district ? 'Başka bir kategori seç ya da ilçeyi "Tüm Ordu" yap.' : 'Başka bir kategori seç ya da aşağı çekip yenile.'}
          />
        )
      }
      ListFooterComponent={feed.loadingMore ? <ActivityIndicator style={{ marginVertical: 20 }} color={colors.accent} /> : <View style={{ height: 24 }} />}
      onEndReached={feed.loadMore}
      onEndReachedThreshold={0.6}
      refreshControl={
        <RefreshControl
          refreshing={feed.refreshing}
          onRefresh={() => {
            reloadSources();
            feed.refresh();
          }}
          tintColor={colors.accent}
          colors={[colors.accent]}
          progressViewOffset={insets.top}
        />
      }
      initialNumToRender={8}
      windowSize={9}
    />
    </>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  logo: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  districtBtn: { height: 42, borderRadius: 21, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12 },
  backdrop: { flex: 1, backgroundColor: '#0008' },
  sheet: { paddingHorizontal: 20, paddingTop: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
  districtGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 8 },
  districtChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  sourceStrip: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4, gap: 4 },
  sourceItem: { alignItems: 'center', gap: 5, width: 74 },
  sourceCircle: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  chips: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  section: { fontSize: 20, fontWeight: '800', paddingHorizontal: 16, marginBottom: 10 },
});
