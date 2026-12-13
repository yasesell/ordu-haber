import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useApp } from '../lib/store';
import { Text, TextInput } from './Text';

type IconName = keyof typeof Ionicons.glyphMap;

export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  busy,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  style?: ViewStyle;
}) {
  const { colors } = useApp();
  const bg = { primary: colors.accent, secondary: colors.surface2, danger: '#C62828', ghost: 'transparent' }[variant];
  const fg = variant === 'secondary' || variant === 'ghost' ? colors.text : '#fff';
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: '800', fontSize: 15.5 }}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const { colors } = useApp();
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={{ color: colors.textSoft, fontSize: 13.5, fontWeight: '700', marginBottom: 7 }}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        {...props}
        style={[
          styles.input,
          { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
          props.multiline && { minHeight: 90, textAlignVertical: 'top', paddingTop: 12 },
          props.style,
        ]}
      />
      {hint ? <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 6, lineHeight: 17 }}>{hint}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useApp();
  return <View style={[styles.card, { backgroundColor: colors.surface }, style]}>{children}</View>;
}

/** Ayarlar/yönetim listelerindeki satır */
export function ListRow({
  icon,
  label,
  value,
  onPress,
  color,
  last,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress?: () => void;
  color?: string;
  last?: boolean;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, pressed && { opacity: 0.6 }]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <Ionicons name={icon} size={20} color={color ?? colors.accent} />
      <Text style={{ flex: 1, color: color ?? colors.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
      {value ? <Text style={{ color: colors.muted, fontSize: 14 }}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={17} color={colors.muted} /> : null}
    </Pressable>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const { colors } = useApp();
  return (
    <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, marginHorizontal: 20, marginTop: 18, marginBottom: 8 }}>
      {children.toLocaleUpperCase('tr-TR')}
    </Text>
  );
}

const styles = StyleSheet.create({
  btn: { height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 50, fontSize: 16 },
  card: { marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
});
