import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { initials, timeAgo, type Article, type Source } from '../lib/news';
import { similarTo } from '../lib/similar';
import { useApp } from '../lib/store';
import { categoryColors } from '../lib/theme';
import { Text } from './Text';

export type SourceMap = Record<string, Source>;

const open = (a: Article) => router.push({ pathname: '/haber/[id]', params: { id: a.id } });

/** Kaynağın renkli baş harfi + adı */
export function SourceBadge({ source, size = 'sm', light }: { source?: Source; size?: 'sm' | 'md'; light?: boolean }) {
  const { colors } = useApp();
  if (!source) return null;
  const d = size === 'md' ? 22 : 16;
  return (
    <View style={styles.badgeRow}>
      <View style={[styles.badgeDot, { width: d, height: d, borderRadius: d / 3, backgroundColor: source.color }]}>
        <Text style={{ color: '#fff', fontSize: d * 0.55, fontWeight: '800' }}>{initials(source.name)}</Text>
      </View>
      <Text numberOfLines={1} style={{ color: light ? 'rgba(255,255,255,0.92)' : colors.textSoft, fontSize: size === 'md' ? 14 : 12.5, fontWeight: '700' }}>
        {source.name}
      </Text>
    </View>
  );
}

function CategoryTag({ category, onImage }: { category: string | null; onImage?: boolean }) {
  if (!category) return null;
  const c = categoryColors[category] ?? '#D7263D';
  return (
    <View style={[styles.tag, { backgroundColor: onImage ? c : `${c}1F` }]}>
      <Text style={{ color: onImage ? '#fff' : c, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 }}>
        {category.toLocaleUpperCase('tr-TR')}
      </Text>
    </View>
  );
}

function Placeholder({ source, style }: { source?: Source; style: object }) {
  return (
    <View style={[style, { backgroundColor: source?.color ?? '#555', alignItems: 'center', justifyContent: 'center' }]}>
      <Ionicons name="newspaper-outline" size={28} color="rgba(255,255,255,0.75)" />
    </View>
  );
}

/** Manşet: büyük görsel, üstünde başlık */
export const HeroCard = memo(function HeroCard({ a, source }: { a: Article; source?: Source }) {
  const { textScale } = useApp();
  return (
    <Pressable onPress={() => open(a)} style={({ pressed }) => [styles.hero, pressed && { opacity: 0.92 }]} accessibilityRole="button" accessibilityLabel={a.title}>
      {a.image_url ? (
        <Image source={a.image_url} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} recyclingKey={a.id} />
      ) : (
        <Placeholder source={source} style={StyleSheet.absoluteFill} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.88)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.heroBody}>
        <CategoryTag category={a.category} onImage />
        <Text numberOfLines={4} style={[styles.heroTitle, { fontSize: 23 * textScale, lineHeight: 29 * textScale }]}>
          {a.title}
        </Text>
        <View style={styles.metaRow}>
          <SourceBadge source={source} light />
          <Text style={styles.heroTime}>· {timeAgo(a.published_at)}</Text>
        </View>
      </View>
    </Pressable>
  );
});

/** Liste satırı: solda başlık, sağda küçük görsel */
export const RowCard = memo(function RowCard({ a, source }: { a: Article; source?: Source }) {
  const { colors, isRead, isBookmarked, textScale } = useApp();
  const read = isRead(a.id);
  return (
    <Pressable
      onPress={() => open(a)}
      style={({ pressed }) => [styles.row, { borderBottomColor: colors.border }, pressed && { backgroundColor: colors.surface2 }]}
      accessibilityRole="button"
      accessibilityLabel={a.title}
    >
      <View style={{ flex: 1, gap: 6 }}>
        <View style={styles.metaRow}>
          <SourceBadge source={source} />
        </View>
        <Text numberOfLines={3} style={{ color: read ? colors.read : colors.text, fontSize: 16.5 * textScale, lineHeight: 22 * textScale, fontWeight: '700' }}>
          {a.title}
        </Text>
        <View style={styles.metaRow}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{timeAgo(a.published_at)}</Text>
          {similarTo(a.id).length ? (
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>· +{similarTo(a.id).length} kaynak</Text>
          ) : null}
          {a.category && a.category !== 'Gündem' ? (
            <Text style={{ color: categoryColors[a.category] ?? colors.muted, fontSize: 12, fontWeight: '700' }}>· {a.category}</Text>
          ) : null}
          {isBookmarked(a.id) ? <Ionicons name="bookmark" size={12} color={colors.accent} /> : null}
        </View>
      </View>
      {a.image_url ? (
        <Image source={a.image_url} style={styles.thumb} contentFit="cover" transition={150} recyclingKey={a.id} />
      ) : (
        <Placeholder source={source} style={styles.thumb} />
      )}
    </Pressable>
  );
});

/** Yan kaydırmalı kart: "Öne çıkanlar" şeridinde */
export const MiniCard = memo(function MiniCard({ a, source }: { a: Article; source?: Source }) {
  const { colors } = useApp();
  return (
    <Pressable onPress={() => open(a)} style={({ pressed }) => [styles.mini, { backgroundColor: colors.surface }, pressed && { opacity: 0.85 }]} accessibilityLabel={a.title}>
      {a.image_url ? (
        <Image source={a.image_url} style={styles.miniImg} contentFit="cover" transition={150} recyclingKey={a.id} />
      ) : (
        <Placeholder source={source} style={styles.miniImg} />
      )}
      <View style={{ padding: 10, gap: 6, flex: 1 }}>
        <SourceBadge source={source} />
        <Text numberOfLines={3} style={{ color: colors.text, fontSize: 14, lineHeight: 19, fontWeight: '700' }}>
          {a.title}
        </Text>
      </View>
    </Pressable>
  );
});

export function EmptyState({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text?: string }) {
  const { colors } = useApp();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={icon} size={30} color={colors.accent} />
      </View>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>{title}</Text>
      {text ? <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  badgeDot: { alignItems: 'center', justifyContent: 'center' },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  hero: { height: 380, marginHorizontal: 16, marginTop: 4, marginBottom: 8, borderRadius: 22, overflow: 'hidden', backgroundColor: '#222' },
  heroBody: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18, gap: 10 },
  heroTitle: { color: '#fff', fontWeight: '800' },
  heroTime: { color: 'rgba(255,255,255,0.75)', fontSize: 12.5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  thumb: { width: 96, height: 96, borderRadius: 14 },
  mini: { width: 200, borderRadius: 16, overflow: 'hidden' },
  miniImg: { width: '100%', height: 112 },
  empty: { alignItems: 'center', paddingHorizontal: 40, paddingVertical: 60, gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
