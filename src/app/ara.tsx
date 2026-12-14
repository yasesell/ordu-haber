import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, RowCard } from '../components/cards';
import { Text, TextInput } from '../components/Text';
import { useSources } from '../lib/hooks';
import { track } from '../lib/track';
import { searchArticles, type Article } from '../lib/news';
import { useApp } from '../lib/store';
import { errorText } from '../lib/firebase';

const SUGGESTIONS = ['Fatsa', 'Ünye', 'Altınordu', 'Fındık', 'Orduspor', 'Belediye', 'Boztepe', 'Kaza'];

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useApp();
  const { map } = useSources();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Article[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const req = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults(null);
      return;
    }
    const id = ++req.current;
    setLoading(true);
    const t = setTimeout(() => {
      searchArticles(term)
        .then((rows) => {
          if (id !== req.current) return;
          setResults(rows);
          setError(null);
          track.search(term, rows.length);
        })
        .catch((e) => id === req.current && setError(errorText(e)))
        .finally(() => id === req.current && setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
        <View style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="search" size={19} color={colors.muted} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="Haberlerde ara"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
            style={{ flex: 1, color: colors.text, fontSize: 16, paddingVertical: 0 }}
            accessibilityLabel="Arama"
          />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityLabel="Temizle">
              <Ionicons name="close-circle" size={19} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Text style={{ color: colors.accent, fontSize: 15.5, fontWeight: '700' }}>Vazgeç</Text>
        </Pressable>
      </View>

      {results === null ? (
        <View style={{ padding: 16 }}>
          <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, marginBottom: 10 }}>ÖNERİLER</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SUGGESTIONS.map((s) => (
              <Pressable key={s} onPress={() => setQ(s)} style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={{ color: colors.textSoft, fontWeight: '600', fontSize: 14 }}>{s}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(a) => a.id}
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => <RowCard a={item} source={map[item.source_id]} />}
          ListHeaderComponent={loading ? <ActivityIndicator style={{ marginVertical: 12 }} color={colors.accent} /> : undefined}
          ListEmptyComponent={
            loading ? undefined : <EmptyState icon="search-outline" title={error ? 'Arama yapılamadı' : 'Sonuç bulunamadı'} text={error ?? 'Farklı bir kelime dene.'} />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  input: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 14, borderWidth: 1 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
});
