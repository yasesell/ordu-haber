export const fonts = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  body: 'Figtree_400Regular',
  bodyMedium: 'Figtree_500Medium',
  bodySemi: 'Figtree_600SemiBold',
  bodyBold: 'Figtree_700Bold',
  bodyHeavy: 'Figtree_800ExtraBold',
};

export type Colors = {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  textSoft: string;
  muted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  read: string;
};

export const light: Colors = {
  bg: '#F6F5F2',
  surface: '#FFFFFF',
  surface2: '#EEECE7',
  border: '#E3E0D9',
  text: '#15171C',
  textSoft: '#3A3F4A',
  muted: '#7A7F8B',
  accent: '#D7263D',
  accentText: '#FFFFFF',
  accentSoft: '#FBE4E7',
  read: '#8C909A',
};

export const dark: Colors = {
  bg: '#0F1115',
  surface: '#181B21',
  surface2: '#22262E',
  border: '#2A2F38',
  text: '#F2F3F5',
  textSoft: '#C9CDD5',
  muted: '#8A909C',
  accent: '#F0435A',
  accentText: '#FFFFFF',
  accentSoft: '#3A1A20',
  read: '#6E7380',
};

/** Kategori renkleri: akışta küçük etiketlerde kullanılır */
export const categoryColors: Record<string, string> = {
  Gündem: '#D7263D',
  Asayiş: '#E36414',
  Spor: '#2A9D4B',
  Ekonomi: '#1E6FD9',
  Siyaset: '#6C3FC5',
  Eğitim: '#0E9AA7',
  Sağlık: '#D63384',
  'Kültür-Sanat': '#B7791F',
  Vefat: '#5F6673',
};
