import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold } from '@expo-google-fonts/figtree';
import { getAnalytics, logScreenView } from '@react-native-firebase/analytics';
import { getCrashlytics, recordError } from '@react-native-firebase/crashlytics';
import { getInitialNotification, getMessaging, onMessage, onNotificationOpenedApp, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { Welcome } from '../components/Welcome';
import { initAds } from '../lib/ads';
import { startAppCheck } from '../lib/firebase';
import { initPremium } from '../lib/premium';
import { track } from '../lib/track';
import { AppProvider, useApp } from '../lib/store';

startAppCheck();

// Uygulama kapalıyken gelen bildirimler: sistem gösterir, burada iş yok
setBackgroundMessageHandler(getMessaging(), async () => undefined);

const openArticleFrom = (data?: Record<string, unknown>) => {
  if (data?.type === 'source') {
    router.push('/yonetim/kaynaklar');
    return;
  }
  if (data?.type === 'bulten' && typeof data.bulletinId === 'string') {
    router.push({ pathname: '/bulten/[id]', params: { id: data.bulletinId } });
    return;
  }
  if (data?.type === 'spor') {
    router.push('/spor');
    return;
  }
  if (data?.type === 'tip') {
    router.push('/yonetim/ihbarlar');
    return;
  }
  const id = typeof data?.articleId === 'string' ? data.articleId : undefined;
  if (id) router.push({ pathname: '/haber/[id]', params: { id, from: 'bildirim' } });
};

function Root() {
  const { colors, isDark } = useApp();
  const pathname = usePathname();
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  useEffect(() => {
    initAds();
    initPremium();
  }, []);

  // Ekran istatistiği (kullanıcı kapatmışsa Firebase göndermez)
  useEffect(() => {
    logScreenView(getAnalytics(), { screen_name: pathname, screen_class: pathname }).catch(() => undefined);
  }, [pathname]);

  // Bildirime dokununca ilgili haberi aç; uygulama açıkken gelirse sor
  useEffect(() => {
    const m = getMessaging();
    getInitialNotification(m)
      .then((msg) => msg && (track.notificationOpen(msg.data), setTimeout(() => openArticleFrom(msg.data), 400)))
      .catch(() => undefined);
    const offOpen = onNotificationOpenedApp(m, (msg) => (track.notificationOpen(msg.data), openArticleFrom(msg.data)));
    const offMsg = onMessage(m, async (msg) => {
      const title = msg.notification?.title ?? 'Ordu Haber';
      const body = msg.notification?.body ?? '';
      Alert.alert(title, body, msg.data?.articleId || msg.data?.type ? [{ text: 'Kapat', style: 'cancel' }, { text: 'Aç', onPress: () => (track.notificationOpen(msg.data), openArticleFrom(msg.data)) }] : undefined);
    });
    return () => {
      offOpen();
      offMsg();
    };
  }, []);
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="haber/[id]" />
        <Stack.Screen name="kaynak/[id]" />
        <Stack.Screen name="ara" options={{ animation: 'fade' }} />
        <Stack.Screen name="bulten/[id]" />
        <Stack.Screen name="iletisim" />
        <Stack.Screen name="giris" options={{ presentation: 'modal' }} />
      </Stack>
      <Welcome />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Figtree_800ExtraBold,
  });
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: '#0F1115' }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <Root />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Ekran çizilirken hata olursa uygulama kapanmak yerine hatayı gösterir */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    recordError(getCrashlytics(), error, 'EkranHatasi');
  }, [error]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#0F1115' }} contentContainerStyle={{ padding: 24, paddingTop: 80 }}>
      <Text style={{ color: '#F2F3F5', fontSize: 22, fontWeight: '800' }}>Bir hata oluştu</Text>
      <Text selectable style={{ color: '#F0435A', marginTop: 12, fontSize: 14 }}>{error.message}</Text>
      <Pressable onPress={retry} style={{ marginTop: 24, backgroundColor: '#6B21A8', padding: 14, borderRadius: 14, alignItems: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>Tekrar dene</Text>
      </Pressable>
    </ScrollView>
  );
}
