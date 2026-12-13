import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DISTRICT_LIST } from '../lib/districts';
import { useApp } from '../lib/store';
import { Text } from './Text';
import { Button } from './ui';

/**
 * İlk açılış: uygulamayı tanıtır, İlçem'i sorar, sonra bildirim iznini ne işe yaradığını söyleyerek ister.
 * (Önceden izin uygulama açılır açılmaz isteniyordu.) Yalnızca yeni kurulumlarda görünür.
 */
export function Welcome() {
  const { colors, ready, welcomed, notify, ilce, setIlce, setNotify, finishWelcome } = useApp();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<0 | 1>(0);
  const [busy, setBusy] = useState(false);
  const visible = ready && !welcomed && notify === null;
  if (!visible) return null;

  return (
    <Modal visible animationType="fade" onRequestClose={finishWelcome} statusBarTranslucent>
      <View style={[styles.wrap, { backgroundColor: colors.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]}>
        {step === 0 ? (
          <>
            <View style={{ alignItems: 'center', gap: 10 }}>
              <Image source={require('../../assets/logo-badge.png')} style={{ width: 72, height: 72 }} contentFit="contain" />
              <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800', textAlign: 'center' }}>Ordu Haber</Text>
              <Text style={{ color: colors.textSoft, fontSize: 15.5, textAlign: 'center', lineHeight: 22 }}>
                Ordu’nun ve ilçelerinin yerel haber sitelerini tek yerde topluyoruz. Hangi ilçenin haberlerini öne çıkaralım?
              </Text>
            </View>
            <ScrollView style={{ flex: 1, marginTop: 18 }} contentContainerStyle={styles.grid}>
              {[{ id: null as string | null, name: 'Tüm Ordu' }, ...DISTRICT_LIST].map((d) => {
                const on = d.id === ilce;
                return (
                  <Pressable
                    key={d.id ?? 'tum'}
                    onPress={() => setIlce(d.id)}
                    style={[styles.chip, { backgroundColor: on ? colors.accent : colors.surface, borderColor: on ? colors.accent : colors.border }]}
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '700', fontSize: 14.5 }}>{d.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Button label="Devam" icon="arrow-forward" onPress={() => setStep(1)} />
          </>
        ) : (
          <>
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, paddingHorizontal: 8 }}>
              <View style={[styles.bell, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="notifications" size={40} color={colors.accent} />
              </View>
              <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800', textAlign: 'center' }}>Son dakikadan haberin olsun</Text>
              <Text style={{ color: colors.textSoft, fontSize: 15.5, textAlign: 'center', lineHeight: 22 }}>
                Yalnızca önemli gelişmelerde, günde en fazla birkaç bildirim. Gece 23:00 ile sabah 07:00 arası bildirim gelmez. İlçeyi ve konuları Ayarlar’dan değiştirebilirsin.
              </Text>
            </View>
            <View style={{ gap: 10 }}>
              <Button
                label="Bildirimleri aç"
                icon="notifications-outline"
                busy={busy}
                onPress={async () => {
                  setBusy(true);
                  await setNotify(true).catch(() => false);
                  setBusy(false);
                }}
              />
              <Button label="Şimdi değil" variant="ghost" onPress={() => setNotify(false)} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', paddingBottom: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  bell: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
});
