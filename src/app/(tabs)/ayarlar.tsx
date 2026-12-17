import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Text } from '../../components/Text';
import { Button, ListRow } from '../../components/ui';
import { privacyOptionsRequired, showPrivacyOptions } from '../../lib/ads';
import { NOTIFY_CATEGORIES, useApp, type ThemeMode } from '../../lib/store';
import { track } from '../../lib/track';
import { DISTRICTS, DISTRICT_LIST } from '../../lib/districts';
import { usePremium } from '../../lib/premium';
import { errorText } from '../../lib/firebase';
import { CONTACT } from '../../lib/contact';

const THEMES: { id: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'system', label: 'Sistem', icon: 'phone-portrait-outline' },
  { id: 'light', label: 'Açık', icon: 'sunny-outline' },
  { id: 'dark', label: 'Koyu', icon: 'moon-outline' },
];

function ToggleRow({ icon, title, sub, value, onChange }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useApp();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>{sub}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" accessibilityLabel={title} />
    </View>
  );
}

export default function SettingsScreen() {
  const [adPrivacy, setAdPrivacy] = useState(false);
  useEffect(() => {
    privacyOptionsRequired().then(setAdPrivacy);
  }, []);
  const {
    colors, theme, setTheme, textScale, setTextScale, read, clearRead, bookmarks, account, authReady, syncing, signOut, deleteAccount,
    notify, setNotify, analytics, setAnalytics, notifyMode, notifyIlceler, notifyMuted, setNotifyPrefs,
    notifyBulletin, notifyMatch, personalize, setPersonalize,
  } = useApp();
  const premium = usePremium();
  const toggleNotifyIlce = (id: string) => {
    if (notifyIlceler.includes(id)) setNotifyPrefs({ notifyIlceler: notifyIlceler.filter((x) => x !== id) });
    else if (notifyIlceler.length >= 3) Alert.alert('En fazla 3 ilçe', 'Bildirim için en fazla 3 ilçe seçebilirsin.');
    else setNotifyPrefs({ notifyIlceler: [...notifyIlceler, id] });
  };

  const toggleNotify = async (on: boolean) => {
    const ok = await setNotify(on).catch(() => false);
    if (on && !ok) {
      Alert.alert('Bildirim izni kapalı', 'Bildirimleri açmak için telefonun Ayarlar → Uygulamalar → Ordu Haber → Bildirimler bölümünden izin ver.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Ayarları aç', onPress: () => Linking.openSettings() },
      ]);
    }
  };

  const confirmSignOut = () =>
    Alert.alert('Çıkış yapılsın mı?', 'Kaydettiğin haberler hesabında kalır, tekrar giriş yapınca geri gelir.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: () => signOut().catch(() => undefined) },
    ]);

  const confirmDelete = () =>
    Alert.alert('Hesabın silinsin mi?', 'Ordu Haber hesabın ve buluttaki kaydedilen haberlerin kalıcı olarak silinir. Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Hesabı sil',
        style: 'destructive',
        onPress: () => deleteAccount().catch((e) => Alert.alert('Silinemedi', errorText(e))),
      },
    ]);

  const Card = ({ children }: { children: React.ReactNode }) => (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>{children}</View>
  );
  const Label = ({ children }: { children: string }) => (
    <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, marginHorizontal: 20, marginTop: 18, marginBottom: 8 }}>
      {children.toLocaleUpperCase('tr-TR')}
    </Text>
  );

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <ScreenHeader title="Ayarlar" />

      <Label>Hesap</Label>
      {!authReady ? (
        <Card>
          <ActivityIndicator color={colors.accent} />
        </Card>
      ) : account ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12 }}>
            <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
              {account.photo ? (
                <Image source={account.photo} style={{ width: 48, height: 48, borderRadius: 24 }} />
              ) : (
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{account.name.charAt(0).toLocaleUpperCase('tr-TR')}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{account.name}</Text>
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13 }}>{account.email}</Text>
            </View>
            {account.isAdmin && (
              <View style={{ backgroundColor: colors.accentSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 }}>
                <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800' }}>YÖNETİCİ</Text>
              </View>
            )}
          </View>
          <View style={[styles.sep, { backgroundColor: colors.border, marginTop: 0 }]} />
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18 }}>
            {syncing ? 'Kaydedilenler eşitleniyor…' : 'Kaydettiğin haberler bu hesaba bağlı; giriş yaptığın her cihazda görünür.'}
          </Text>
        </Card>
      ) : (
        <Card>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>Giriş yap</Text>
          <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 12 }}>
            {Platform.OS === 'ios'
              ? 'Kaydettiğin haberler telefon değişse de kaybolmasın. Apple ya da Google hesabınla tek dokunuşta girersin.'
              : 'Kaydettiğin haberler telefon değişse de kaybolmasın. Google hesabınla tek dokunuşta girersin.'}
          </Text>
          <Button
            label={Platform.OS === 'ios' ? 'Giriş yap' : 'Google ile giriş yap'}
            icon={Platform.OS === 'ios' ? 'person-circle-outline' : 'logo-google'}
            onPress={() => router.push('/giris')}
          />
        </Card>
      )}

      <Label>Bize ulaşın</Label>
      <View style={[styles.card, { backgroundColor: colors.surface, paddingVertical: 2 }]}>
        <ListRow icon="mail-outline" label="İletişim" value={CONTACT.email} onPress={() => router.push('/iletisim')} last />
      </View>

      <Label>Katkı</Label>
      <View style={[styles.card, { backgroundColor: colors.surface, paddingVertical: 2 }]}>
        {/* iOS'ta abonelik App Store'da satışa çıkmadıysa (ücretli uygulama sözleşmesi bekleniyor) satır gizlenir */}
        {Platform.OS === 'ios' && !premium.available && !premium.active ? (
          <ListRow icon="megaphone-outline" label="Haber ihbar et" value="Fotoğraflı" onPress={() => router.push('/ihbar')} last />
        ) : (
          <>
            <ListRow icon="megaphone-outline" label="Haber ihbar et" value="Fotoğraflı" onPress={() => router.push('/ihbar')} />
            <ListRow icon="sparkles-outline" label="Reklamsız Ordu Haber" value={premium.active ? 'Etkin' : undefined} onPress={() => router.push('/reklamsiz')} last />
          </>
        )}
      </View>

      {account?.isAdmin && (
        <>
          <Label>Yönetim</Label>
          <View style={[styles.card, { backgroundColor: colors.surface, paddingVertical: 2 }]}>
            <ListRow icon="speedometer-outline" label="Yönetim paneli" onPress={() => router.push('/yonetim')} last />
          </View>
        </>
      )}

      <Label>Bildirimler</Label>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="notifications-outline" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Son dakika bildirimleri</Text>
            <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>Önemli haberlerde telefonuna bildirim gelir (günde en fazla birkaç tane)</Text>
          </View>
          <Switch value={!!notify} onValueChange={toggleNotify} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" />
        </View>
        {notify ? (
          <View style={{ marginTop: 14, gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([['all', 'Tüm Ordu'], ['ilce', 'Seçtiğim ilçeler']] as const).map(([id, label]) => {
                const on = notifyMode === id;
                return (
                  <Pressable key={id} onPress={() => setNotifyPrefs({ notifyMode: id })} style={[styles.seg, { backgroundColor: on ? colors.accent : colors.surface2 }]} accessibilityState={{ selected: on }}>
                    <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '700', fontSize: 13.5 }}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {notifyMode === 'ilce' && (
              <View>
                <Text style={{ color: colors.muted, fontSize: 12.5, marginBottom: 8 }}>
                  {notifyIlceler.length ? `Seçili: ${notifyIlceler.map((i) => DISTRICTS[i]).join(', ')}` : 'En fazla 3 ilçe seç. Seçmezsen tüm Ordu’nun son dakikaları gelir.'}
                </Text>
                <View style={styles.wrap}>
                  {DISTRICT_LIST.map((d) => {
                    const on = notifyIlceler.includes(d.id);
                    return (
                      <Pressable key={d.id} onPress={() => toggleNotifyIlce(d.id)} style={[styles.pill, { backgroundColor: on ? colors.accent : colors.surface2 }]} accessibilityState={{ selected: on }}>
                        <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 13 }}>{d.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            <View>
              <Text style={{ color: colors.muted, fontSize: 12.5, marginBottom: 8 }}>Hangi konularda bildirim gelsin?</Text>
              <View style={styles.wrap}>
                {NOTIFY_CATEGORIES.map((c) => {
                  const on = !notifyMuted.includes(c);
                  return (
                    <Pressable
                      key={c}
                      onPress={() => setNotifyPrefs({ notifyMuted: on ? [...notifyMuted, c] : notifyMuted.filter((x) => x !== c) })}
                      style={[styles.pill, { backgroundColor: on ? colors.accentSoft : colors.surface2 }]}
                      accessibilityState={{ selected: on }}
                    >
                      {on ? <Ionicons name="checkmark" size={13} color={colors.accent} /> : null}
                      <Text style={{ color: on ? colors.accent : colors.muted, fontWeight: '700', fontSize: 13 }}>{c}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <ToggleRow
              icon="sunny-outline"
              title="Sabah ve akşam bülteni"
              sub="08:00 ve 19:00'da günün öne çıkan 5 haberi, hava ve fındık fiyatı"
              value={notifyBulletin}
              onChange={(v) => (setNotifyPrefs({ notifyBulletin: v }), track.setting('bulten', v))}
            />
            <ToggleRow
              icon="football-outline"
              title="Maç günü"
              sub="Ordu takımlarının maç saati hatırlatması ve maç sonucu"
              value={notifyMatch}
              onChange={(v) => (setNotifyPrefs({ notifyMatch: v }), track.setting('mac', v))}
            />
          </View>
        ) : null}
      </Card>

      <Label>Akış</Label>
      <Card>
        <ToggleRow
          icon="sparkles-outline"
          title="Senin için sıralama"
          sub="Okuduğun konu ve ilçelere göre Tümü akışını hafifçe düzenler. İlgilerin yalnızca bu telefonda tutulur."
          value={personalize}
          onChange={(v) => (setPersonalize(v), track.setting('senin_icin', v))}
        />
      </Card>

      <Label>Görünüm</Label>
      <Card>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {THEMES.map((t) => {
            const on = theme === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setTheme(t.id)}
                style={[styles.seg, { backgroundColor: on ? colors.accent : colors.surface2 }]}
                accessibilityState={{ selected: on }}
              >
                <Ionicons name={t.icon} size={18} color={on ? '#fff' : colors.textSoft} />
                <Text style={{ color: on ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 13.5 }}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Label>Yazı boyutu</Label>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => setTextScale(Math.round((textScale - 0.1) * 10) / 10)} style={[styles.round, { backgroundColor: colors.surface2 }]} accessibilityLabel="Yazıyı küçült">
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>A−</Text>
          </Pressable>
          <Text style={{ flex: 1, color: colors.text, fontSize: 17 * textScale, fontWeight: '700', textAlign: 'center' }}>
            Ordu'da bugün
          </Text>
          <Pressable onPress={() => setTextScale(Math.round((textScale + 0.1) * 10) / 10)} style={[styles.round, { backgroundColor: colors.surface2 }]} accessibilityLabel="Yazıyı büyüt">
            <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800' }}>A+</Text>
          </Pressable>
        </View>
      </Card>

      <Label>Okuma</Label>
      <Card>
        <Row icon="bookmark-outline" text="Kaydedilen haber" value={String(bookmarks.length)} />
        <View style={[styles.sep, { backgroundColor: colors.border }]} />
        <Pressable
          onPress={() =>
            Alert.alert('Okundu işaretleri silinsin mi?', 'Okuduğun haberler yeniden okunmamış görünür.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: clearRead },
            ])
          }
        >
          <Row icon="checkmark-done-outline" text="Okundu işaretlerini temizle" value={String(read.length)} />
        </Pressable>
      </Card>

      <Label>Gizlilik</Label>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="analytics-outline" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Kullanım istatistikleri</Text>
            <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>Anonim; uygulamayı geliştirmemize yardım eder</Text>
          </View>
          <Switch value={analytics} onValueChange={setAnalytics} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" />
        </View>
        <View style={[styles.sep, { backgroundColor: colors.border }]} />
        {adPrivacy && (
          <>
            <Pressable onPress={showPrivacyOptions}>
              <Row icon="megaphone-outline" text="Reklam tercihleri" />
            </Pressable>
            <View style={[styles.sep, { backgroundColor: colors.border }]} />
          </>
        )}
        <Pressable onPress={() => WebBrowser.openBrowserAsync('https://kodlune.com/orduhaber/gizlilik.html').catch(() => undefined)}>
          <Row icon="document-text-outline" text="Gizlilik politikası" />
        </Pressable>
      </Card>

      <Label>Hakkında</Label>
      <Card>
        <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 21 }}>
          Ordu Haber, Ordu'nun yerel haber sitelerinin herkese açık RSS akışlarını tek yerde toplar. Haberin tamamı ve tüm hakları ilgili yayın kuruluşuna aittir; her haberden kaynağına gidebilirsin.
        </Text>
        <Text style={{ color: colors.textSoft, fontSize: 14, lineHeight: 21, marginTop: 8 }}>
          Yayıncı: {CONTACT.publisher} · İletişim: {CONTACT.email}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 10 }}>Sürüm {Constants.expoConfig?.version ?? '1.0.0'}</Text>
      </Card>

      {account && (
        <View style={[styles.card, { backgroundColor: colors.surface, marginTop: 18, paddingVertical: 2 }]}>
          <ListRow icon="log-out-outline" label="Çıkış yap" onPress={confirmSignOut} />
          <ListRow icon="trash-outline" label="Hesabı sil" color="#E53935" onPress={confirmDelete} last />
        </View>
      )}
    </ScrollView>
  );

  function Row({ icon, text, value }: { icon: keyof typeof Ionicons.glyphMap; text: string; value?: string }) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
        <Ionicons name={icon} size={20} color={colors.accent} />
        <Text style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' }}>{text}</Text>
        {value ? <Text style={{ color: colors.muted, fontSize: 14 }}>{value}</Text> : null}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, padding: 14, borderRadius: 18 },
  seg: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
});
