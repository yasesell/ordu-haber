import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useApp } from '../lib/store';
import { EmptyState } from './cards';
import { ScreenHeader } from './ScreenHeader';
import { Button } from './ui';

/** Yönetim ekranlarını yalnızca yöneticiye gösterir (asıl koruma veritabanındaki RLS kurallarıdır) */
export function AdminGate({ title, children, need = 'editor' }: { title: string; children: React.ReactNode; need?: 'editor' | 'admin' }) {
  const { colors, account, authReady } = useApp();
  if (account?.isAdmin && (need === 'editor' || account.role === 'admin')) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader back title={title} />
      {!authReady ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
      ) : (
        <>
          <EmptyState
            icon="lock-closed-outline"
            title="Bu bölüm yöneticilere özel"
            text={account?.isAdmin ? 'Bu ekran tam yöneticilere açık; editör hesabın burayı kullanamaz.' : account ? 'Hesabının yönetici yetkisi yok.' : 'Yönetici hesabınla giriş yap.'}
          />
          {!account && <Button label="Giriş yap" icon="log-in-outline" onPress={() => router.push('/giris')} style={{ marginHorizontal: 40 }} />}
        </>
      )}
    </View>
  );
}
