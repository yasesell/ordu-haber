import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, SectionLabel } from '../components/ui';
import { DISTRICTS } from '../lib/districts';
import { useSources } from '../lib/hooks';
import { timeAgo } from '../lib/news';
import { useApp } from '../lib/store';
import {
  fetchPrayer, fetchServices, fetchWeather, nextPrayer, OFFICIAL_OUTAGE_LINKS, PHARMACY_URL, weatherInfo,
  type Prayer, type Services, type Weather,
} from '../lib/today';

const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const KIND: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  su: { label: 'Su', icon: 'water-outline' },
  elektrik: { label: 'Elektrik', icon: 'flash-off-outline' },
  dogalgaz: { label: 'Doğalgaz', icon: 'flame-outline' },
};

export default function TodayScreen() {
  const { colors, ilce } = useApp();
  const { map } = useSources();
  const [w, setW] = useState<Weather | null>(null);
  const [p, setP] = useState<Prayer | null>(null);
  const [s, setS] = useState<Services | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const place = ilce ? DISTRICTS[ilce] : 'Altınordu';

  const load = useCallback(async () => {
    await Promise.all([
      fetchWeather(ilce).then(setW, () => setW(null)),
      fetchPrayer(ilce).then(setP, () => setP(null)),
      fetchServices().then(setS, () => setS(null)),
    ]);
  }, [ilce]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const browse = (url: string) => WebBrowser.openBrowserAsync(url, { toolbarColor: colors.bg, controlsColor: colors.accent }).catch(() => undefined);
  const openArticle = (id: string) => router.push({ pathname: '/haber/[id]', params: { id } });
  const next = p ? nextPrayer(p) : null;
  const outages = s?.kesintiler ?? [];
  const mine = ilce ? outages.filter((k) => !k.ilceler.length || k.ilceler.includes(ilce)) : outages;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title="Ordu’da bugün" subtitle={`${place} için`} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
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
      >
        {loading ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /> : null}

        {w && (
          <>
            <SectionLabel>Hava durumu</SectionLabel>
            <Card style={{ paddingVertical: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Ionicons name={weatherInfo(w.code).icon} size={42} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: 34, fontWeight: '800' }}>{w.now}°</Text>
                  <Text style={{ color: colors.textSoft, fontSize: 14 }}>
                    {weatherInfo(w.code).text} · {place}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', marginTop: 14 }}>
                {w.days.map((d) => (
                  <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                    <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>{DAYS[new Date(`${d.date}T12:00:00`).getDay()]}</Text>
                    <Ionicons name={weatherInfo(d.code).icon} size={20} color={colors.textSoft} />
                    <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                      {d.max}° <Text style={{ color: colors.muted, fontWeight: '500' }}>{d.min}°</Text>
                    </Text>
                    {d.rain >= 30 ? <Text style={{ color: '#1E88E5', fontSize: 11 }}>%{d.rain}</Text> : null}
                  </View>
                ))}
              </View>
            </Card>
            <Text style={[styles.note, { color: colors.muted }]}>Kaynak: Open-Meteo</Text>
          </>
        )}

        {p && (
          <>
            <SectionLabel>Namaz vakitleri</SectionLabel>
            <Card style={{ paddingVertical: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {p.map((x) => {
                  const on = next?.name === x.name;
                  return (
                    <View key={x.name} style={[styles.prayer, on && { backgroundColor: colors.accentSoft }]}>
                      <Text style={{ color: on ? colors.accent : colors.muted, fontSize: 12.5, fontWeight: '700' }}>{x.name}</Text>
                      <Text style={{ color: on ? colors.accent : colors.text, fontSize: 18, fontWeight: '800' }}>{x.time}</Text>
                    </View>
                  );
                })}
              </View>
              {next ? (
                <Text style={{ color: colors.textSoft, fontSize: 13, marginTop: 8, textAlign: 'center' }}>
                  {next.name} vaktine {next.inMin >= 60 ? `${Math.floor(next.inMin / 60)} sa ` : ''}
                  {next.inMin % 60} dk
                </Text>
              ) : null}
            </Card>
            <Text style={[styles.note, { color: colors.muted }]}>Diyanet hesaplama yöntemi (Aladhan); bölgesel farklar için yerel takvimi esas al.</Text>
          </>
        )}

        <SectionLabel>Nöbetçi eczaneler</SectionLabel>
        <Card>
          <Pressable onPress={() => browse(PHARMACY_URL)} style={styles.link} accessibilityRole="link">
            <Ionicons name="medkit-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Bugünkü nöbetçi eczaneler</Text>
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>Ordu Eczacı Odası resmi listesi, tüm ilçeler</Text>
            </View>
            <Ionicons name="open-outline" size={18} color={colors.muted} />
          </Pressable>
        </Card>

        {s?.findik && (
          <>
            <SectionLabel>Fındık fiyatı</SectionLabel>
            <Card>
              <Pressable onPress={() => openArticle(s.findik!.id)} style={{ paddingVertical: 12, gap: 6 }}>
                {s.findik.prices.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                    {s.findik.prices.map((x, i) => (
                      <View key={i}>
                        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{x.tl.toLocaleString('tr-TR')} ₺</Text>
                        <Text style={{ color: colors.muted, fontSize: 12 }}>{x.label || 'kg fiyatı'}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{s.findik.title}</Text>
                <Text style={{ color: colors.muted, fontSize: 12.5 }}>
                  {map[s.findik.sourceId]?.name ?? s.findik.sourceId} · {timeAgo(new Date(s.findik.at).toISOString())} · ayrıntı için dokun
                </Text>
              </Pressable>
            </Card>
          </>
        )}

        <SectionLabel>Kesinti duyuruları</SectionLabel>
        <Card>
          {mine.length === 0 ? (
            <Text style={{ color: colors.muted, paddingVertical: 12, fontSize: 14 }}>
              Son 7 günde {ilce ? `${place} için ` : ''}haberlerde kesinti duyurusu yok.
            </Text>
          ) : (
            mine.map((k, i) => (
              <Pressable
                key={k.id}
                onPress={() => openArticle(k.id)}
                style={[styles.link, i < mine.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              >
                <Ionicons name={KIND[k.kind]?.icon ?? 'alert-circle-outline'} size={20} color="#E36414" />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14.5, fontWeight: '700' }}>
                    {k.title}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {KIND[k.kind]?.label ?? 'Kesinti'} · {map[k.sourceId]?.name ?? k.sourceId} · {timeAgo(new Date(k.at).toISOString())}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </Card>
        <Card style={{ marginTop: 8 }}>
          {OFFICIAL_OUTAGE_LINKS.map((l, i) => (
            <Pressable
              key={l.url}
              onPress={() => browse(l.url)}
              style={[styles.link, i < OFFICIAL_OUTAGE_LINKS.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              accessibilityRole="link"
            >
              <Ionicons name="globe-outline" size={18} color={colors.accent} />
              <Text style={{ flex: 1, color: colors.text, fontSize: 14.5, fontWeight: '600' }}>{l.label}</Text>
              <Ionicons name="open-outline" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </Card>
        <Text style={[styles.note, { color: colors.muted }]}>
          Kesinti duyuruları yerel haber sitelerinden derlenir; kesin bilgi için kurumların resmi sayfalarına bak.
        </Text>

        <SectionLabel>Spor</SectionLabel>
        <Card>
          <Pressable onPress={() => router.push('/spor')} style={styles.link} accessibilityRole="button">
            <Ionicons name="football-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Puan durumu</Text>
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>52 Orduspor, Orduspor 1967, Fatsa Belediyespor · TFF</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        </Card>

        <SectionLabel>Haberin mi var?</SectionLabel>
        <Card>
          <Pressable onPress={() => router.push('/ihbar')} style={styles.link} accessibilityRole="button">
            <Ionicons name="megaphone-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Haber ihbar et</Text>
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>Gördüğünü fotoğrafla gönder; editörler inceleyip yayımlar</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 11.5, marginHorizontal: 20, marginTop: 6, lineHeight: 16 },
  prayer: { width: '33.33%', alignItems: 'center', paddingVertical: 8, borderRadius: 12 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
