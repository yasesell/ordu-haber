import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, RowCard, SourceBadge } from '../../components/cards';
import { Text } from '../../components/Text';
import { useSources } from '../../lib/hooks';
import { cached, fetchArticle, fetchArticles, fullDate, type Article } from '../../lib/news';
import { similarTo } from '../../lib/similar';
import * as admin from '../../lib/admin';
import { admobOn, ArticleAd, onArticleOpened } from '../../lib/ads';
import { HouseAd } from '../../components/HouseAd';
import { useApp } from '../../lib/store';
import { track } from '../../lib/track';
import { errorText } from '../../lib/firebase';
import { categoryColors } from '../../lib/theme';

export default function ArticleScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const insets = useSafeAreaInsets();
  const { colors, textScale, setTextScale, isBookmarked, toggleBookmark, markRead, account, noteInterest } = useApp();
  const { map } = useSources();
  const [a, setA] = useState<Article | null>(() => (id ? cached(id) ?? null : null));
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState<Article[]>([]);
  const [speaking, setSpeaking] = useState(false);
  // Ekrandan çıkınca okumayı durdur
  useEffect(() => () => void Speech.stop(), []);

  useEffect(() => {
    if (!id) return;
    markRead(id);
    onArticleOpened();
    if (!a) fetchArticle(id).then(setA).catch((e) => setError(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Ölçüm: haber yüklenince bir kez
  const tracked = React.useRef<string | null>(null);
  useEffect(() => {
    if (!a || tracked.current === a.id) return;
    tracked.current = a.id;
    track.articleOpen(a, from ?? 'uygulama');
    noteInterest(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.id]);

  useEffect(() => {
    if (!a) return;
    fetchArticles({ sourceId: a.source_id, limit: 6 })
      .then((rows) => setMore(rows.filter((r) => r.id !== a.id).slice(0, 4)))
      .catch(() => undefined);
  }, [a]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!a) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 60 }}>
        {error ? <EmptyState icon="alert-circle-outline" title="Haber açılamadı" text={error} /> : <ActivityIndicator color={colors.accent} />}
        <Pressable onPress={back} style={[styles.floatBack, { top: insets.top + 8, backgroundColor: colors.surface }]} accessibilityLabel="Geri">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
    );
  }

  const source = map[a.source_id];
  const saved = isBookmarked(a.id);
  const openSource = () => (track.sourceClick(a), WebBrowser.openBrowserAsync(a.link, { toolbarColor: colors.bg, controlsColor: colors.accent }).catch(() => undefined));
  const catColor = categoryColors[a.category ?? ''] ?? colors.accent;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
        {a.image_url ? (
          <Image source={a.image_url} style={{ width: '100%', aspectRatio: 16 / 10, backgroundColor: colors.surface2 }} contentFit="cover" transition={200} />
        ) : (
          <View style={{ height: insets.top + 64 }} />
        )}

        <View style={{ padding: 20, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {a.category ? (
              <View style={{ backgroundColor: `${catColor}22`, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 }}>
                <Text style={{ color: catColor, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>{a.category.toLocaleUpperCase('tr-TR')}</Text>
              </View>
            ) : null}
          </View>

          <Text selectable style={{ color: colors.text, fontSize: 27 * textScale, lineHeight: 34 * textScale, fontWeight: '800', letterSpacing: -0.3 }}>
            {a.title}
          </Text>

          <View style={[styles.byline, { borderColor: colors.border }]}>
            <Pressable onPress={() => router.push({ pathname: '/kaynak/[id]', params: { id: a.source_id } })} style={{ flex: 1, gap: 3 }}>
              <SourceBadge source={source} size="md" />
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>
                {a.author ? `${a.author} · ` : ''}
                {fullDate(a.published_at)}
              </Text>
            </Pressable>
          </View>

          {a.summary ? (
            <Text selectable style={{ color: colors.textSoft, fontSize: 18 * textScale, lineHeight: 28 * textScale }}>
              {a.summary}
            </Text>
          ) : null}

          {a.source_id === 'okur' ? (
            <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
              Okur haberi: bir okurumuzun ihbarı, Ordu Haber editörlerince incelenip yayımlandı.
            </Text>
          ) : (
            <>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
            Bu bir özettir. Haberin tamamı ve tüm hakları {source?.name ?? 'kaynak siteye'} aittir.
          </Text>

          <Pressable onPress={openSource} style={({ pressed }) => [styles.sourceCta, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && { opacity: 0.8 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 15.5, fontWeight: '800' }}>Haberin devamını oku</Text>
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>
                {a.link.replace(/^https?:\/\/(www\.)?/, '')}
              </Text>
            </View>
            <Ionicons name="open-outline" size={20} color={colors.accent} />
          </Pressable>
            </>
          )}
        </View>

        {similarTo(a.id).length > 0 && (
          <View>
            <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', paddingHorizontal: 16, marginTop: 14, marginBottom: 4 }}>
              Bu haber diğer kaynaklarda
            </Text>
            {similarTo(a.id).map((m) => (
              <RowCard key={m.id} a={m} source={map[m.source_id]} />
            ))}
          </View>
        )}

        {/* Haberlerin yarısında yerel reklam (yoksa AdMob), yarısında AdMob */}
        {(a.id.charCodeAt(0) + a.id.charCodeAt(1)) % 2 === 0 || !admobOn() ? (
          <HouseAd where="haber" slot={a.id.charCodeAt(0) + a.id.charCodeAt(1)} fallback={admobOn() ? <ArticleAd /> : null} />
        ) : (
          <ArticleAd />
        )}

        {more.length > 0 && (
          <View>
            <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', paddingHorizontal: 16, marginTop: 8, marginBottom: 4 }}>
              {source?.name ?? 'Kaynaktan'} · diğer haberler
            </Text>
            {more.map((m) => (
              <RowCard key={m.id} a={m} source={map[m.source_id]} />
            ))}
          </View>
        )}
      </ScrollView>

      <Pressable onPress={back} style={[styles.floatBack, { top: insets.top + 8, backgroundColor: colors.surface }]} accessibilityLabel="Geri" hitSlop={8}>
        <Ionicons name="chevron-back" size={22} color={colors.text} />
      </Pressable>

      <View style={[styles.bar, { paddingBottom: insets.bottom + 10, backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <BarBtn icon="text-outline" label="Yazı boyutu" onPress={() => setTextScale(textScale >= 1.3 ? 0.9 : Math.round((textScale + 0.1) * 10) / 10)} />
        <BarBtn
          icon={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
          label={speaking ? 'Okumayı durdur' : 'Sesli dinle'}
          active={speaking}
          onPress={() => {
            if (speaking) {
              Speech.stop();
              setSpeaking(false);
              return;
            }
            setSpeaking(true);
            track.listen(a);
            const text = `${a.title}. ${a.summary ?? ''}. Kaynak: ${source?.name ?? ''}.`;
            Speech.speak(text, { language: 'tr-TR', rate: 0.95, onDone: () => setSpeaking(false), onStopped: () => setSpeaking(false), onError: () => setSpeaking(false) });
          }}
        />
        <BarBtn
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          label={saved ? 'Kaydedildi' : 'Kaydet'}
          active={saved}
          onPress={() => {
            Haptics.selectionAsync().catch(() => undefined);
            track.bookmark(a, !saved);
            toggleBookmark(a);
          }}
        />
        <BarBtn icon="share-social-outline" label="Paylaş" onPress={() => {
            const url = `https://orduhaber-99edd.web.app/h/${a.id}`;
            track.share(a);
            Share.share({ message: `${a.title}\n${url}`, url }).catch(() => undefined);
          }} />
        {account?.isAdmin && <BarBtn icon="shield-outline" label="Yönet" onPress={() => manage(a)} />}
        <Pressable onPress={openSource} style={[styles.primary, { backgroundColor: colors.accent }]} accessibilityLabel="Kaynakta aç">
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Kaynakta aç</Text>
        </Pressable>
      </View>
    </View>
  );

  function manage(item: Article) {
    const run = (fn: () => Promise<unknown>, done: string) => () =>
      fn()
        .then(() => Alert.alert(done, 'Akışı aşağı çekip yenileyince görünür.'))
        .catch((e) => Alert.alert('Yapılamadı', errorText(e)));
    Alert.alert('Yönetici işlemleri', item.title, [
      { text: 'Manşete sabitle', onPress: run(() => admin.setPinned(item.id, true), 'Manşete sabitlendi') },
      ...(account?.role === 'admin'
        ? [{ text: 'Manşet + bildirim gönder', onPress: run(() => admin.setPinned(item.id, true, true), 'Manşete sabitlendi, bildirim gönderildi') }]
        : []),
      { text: 'Haberi gizle', style: 'destructive', onPress: run(() => admin.setHidden(item.id, true), 'Haber gizlendi') },
      // Android bir uyarıda en fazla 3 düğme gösterir; tam yöneticide "Vazgeç" yerine dışarı dokunarak kapanır
      ...(account?.role === 'admin' ? [] : [{ text: 'Vazgeç', style: 'cancel' as const }]),
    ], { cancelable: true });
  }

  function BarBtn({ icon, label, onPress, active }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean }) {
    return (
      <Pressable onPress={onPress} style={styles.barBtn} accessibilityLabel={label} hitSlop={6}>
        <Ionicons name={icon} size={23} color={active ? colors.accent : colors.text} />
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  floatBack: { position: 'absolute', left: 14, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  byline: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  sourceCta: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, marginTop: 6 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', paddingTop: 10, paddingHorizontal: 12, gap: 4, borderTopWidth: StyleSheet.hairlineWidth },
  barBtn: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  primary: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
});
