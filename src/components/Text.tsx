import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleSheet,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { fonts } from '../lib/theme';

/**
 * Uygulamadaki tüm yazılar bu bileşenden geçer: kalınlık ve boyuta göre doğru yazı tipini seçer.
 * Büyük ve kalın yazılar Bricolage Grotesque (başlık), geri kalanı Figtree (metin) olur.
 * Android'de özel yazı tipiyle fontWeight birlikte kullanılınca sistem yazı tipine düşebildiği için
 * kalınlık yazı tipi dosyasıyla verilir.
 */
function familyFor(style: TextStyle): string {
  if (style.fontFamily) return style.fontFamily;
  const w = String(style.fontWeight ?? '400');
  const size = style.fontSize ?? 14;
  const heavy = w === '800' || w === '900';
  const bold = heavy || w === '700' || w === 'bold';
  if (size >= 19 && bold) return heavy ? fonts.displayHeavy : fonts.display;
  if (heavy) return fonts.bodyHeavy;
  if (bold) return fonts.bodyBold;
  if (w === '600') return fonts.bodySemi;
  if (w === '500') return fonts.bodyMedium;
  return fonts.body;
}

export function Text({ style, ...props }: TextProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  return <RNText {...props} style={[style, { fontFamily: familyFor(flat), fontWeight: 'normal' }]} />;
}

export function TextInput({ style, ...props }: TextInputProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  return <RNTextInput {...props} style={[style, { fontFamily: familyFor(flat), fontWeight: 'normal' }]} />;
}
