import { Image } from 'expo-image';
import React from 'react';
import { View } from 'react-native';
import { initials, type Source } from '../lib/news';
import { Text } from './Text';

/**
 * Kaynakların özgün rozetleri (assets/logos; kaynak sitelerin logoları değil, Ordu Haber'e özel çizildi).
 * Rozeti olmayan yeni kaynaklar renkli baş harfle gösterilir.
 */
const LOGOS: Record<string, number> = {
  ordugazete: require('../../assets/logos/ordugazete.png'),
  orduolay: require('../../assets/logos/orduolay.png'),
  orduulak: require('../../assets/logos/orduulak.png'),
  orduajans: require('../../assets/logos/orduajans.png'),
  orducu: require('../../assets/logos/orducu.png'),
  unyenet: require('../../assets/logos/unyenet.png'),
  unyegundem: require('../../assets/logos/unyegundem.png'),
  unyemedya: require('../../assets/logos/unyemedya.png'),
  unyehaber: require('../../assets/logos/unyehaber.png'),
  unyesosyal: require('../../assets/logos/unyesosyal.png'),
  fatsasoz: require('../../assets/logos/fatsasoz.png'),
  fatsagunes: require('../../assets/logos/fatsagunes.png'),
  okur: require('../../assets/logos/okur.png'),
};

export function SourceLogo({ source, size, radius, border }: { source: Pick<Source, 'id' | 'name' | 'color'>; size: number; radius?: number; border?: string }) {
  const r = radius ?? size / 2;
  const logo = LOGOS[source.id];
  const frame = { width: size, height: size, borderRadius: r, ...(border ? { borderWidth: 2, borderColor: border } : {}) };
  if (logo) return <Image source={logo} style={frame} contentFit="cover" accessibilityLabel={source.name} />;
  return (
    <View style={[frame, { backgroundColor: source.color, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: '#fff', fontSize: size * 0.38, fontWeight: '800' }}>{initials(source.name)}</Text>
    </View>
  );
}
