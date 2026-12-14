import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useAdFree } from '../lib/ads';
import { loadHouseAds, pickHouseAd, type HouseAd as Ad } from '../lib/houseads';
import { useApp } from '../lib/store';
import { trackAd } from '../lib/track';
import { Text } from './Text';

/** Yerel esnaf reklamı kartı. Uygun reklam yoksa `fallback` (ör. AdMob) gösterilir. */
export function HouseAd({ where, slot, fallback = null }: { where: 'akis' | 'haber'; slot: number; fallback?: React.ReactNode }) {
  const { colors, ilce } = useApp();
  const adFree = useAdFree();
  const [ad, setAd] = useState<Ad | null | undefined>(undefined);
  const seen = useRef(false);

  useEffect(() => {
    let alive = true;
    loadHouseAds().then((ads) => alive && setAd(pickHouseAd(ads, where, ilce, slot)));
    return () => {
      alive = false;
    };
  }, [where, ilce, slot]);

  useEffect(() => {
    if (ad && !seen.current) {
      seen.current = true;
      trackAd(ad.id, 'imp');
    }
  }, [ad]);

  if (adFree) return null;
  if (ad === undefined) return null;
  if (!ad) return <>{fallback}</>;

  const open = () => {
    trackAd(ad.id, 'click');
    Linking.openURL(ad.url).catch(() => undefined);
  };

  return (
    <Pressable
      onPress={open}
      accessibilityRole="link"
      accessibilityLabel={`Reklam: ${ad.advertiser}. ${ad.title || ad.text}`}
      style={{ marginHorizontal: 16, marginVertical: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
    >
      {ad.imageUrl ? <Image source={ad.imageUrl} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: colors.surface2 }} contentFit="cover" /> : null}
      <View style={{ padding: 12, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 }}>
            <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 }}>REKLAM</Text>
          </View>
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700', flex: 1 }}>{ad.advertiser}</Text>
        </View>
        {!!ad.title && <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{ad.title}</Text>}
        {!!ad.text && <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 19 }}>{ad.text}</Text>}
      </View>
    </Pressable>
  );
}
