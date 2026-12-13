import { Ionicons } from '@expo/vector-icons';
import { BottomTabBar, Tabs } from 'expo-router/tabs';
import React from 'react';
import type { ColorValue } from 'react-native';
import { AnchorAd } from '../../lib/ads';
import { useApp } from '../../lib/store';
import { fonts } from '../../lib/theme';

type Icon = keyof typeof Ionicons.glyphMap;
const tab = (title: string, icon: Icon, active: Icon) => ({
  title,
  tabBarAccessibilityLabel: title,
  tabBarIcon: ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => (
    <Ionicons name={focused ? active : icon} size={size - 1} color={color as string} />
  ),
});

export default function TabsLayout() {
  const { colors } = useApp();
  return (
    <Tabs
      tabBar={(props) => (
        <>
          <AnchorAd />
          <BottomTabBar {...props} />
        </>
      )}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontFamily: fonts.bodySemi, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={tab('Akış', 'newspaper-outline', 'newspaper')} />
      <Tabs.Screen name="kaynaklar" options={tab('Kaynaklar', 'albums-outline', 'albums')} />
      <Tabs.Screen name="kaydedilenler" options={tab('Kaydedilenler', 'bookmark-outline', 'bookmark')} />
      <Tabs.Screen name="ayarlar" options={tab('Ayarlar', 'settings-outline', 'settings')} />
    </Tabs>
  );
}
