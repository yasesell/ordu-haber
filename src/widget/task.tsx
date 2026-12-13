import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { DISTRICTS } from '../lib/districts';
import { HeadlinesWidget, type WidgetItem } from './Headlines';

/**
 * Widget görevleri uygulama kapalıyken de çalışır: son manşetleri sunucudan (önbellekli, tek istek) alır.
 * İlçe, uygulamada seçilen "İlçem"dir.
 */
async function load(): Promise<{ items: WidgetItem[]; place: string }> {
  let ilce: string | null = null;
  let dark = false;
  try {
    const raw = await AsyncStorage.getItem('ordu-haber:v1');
    const s = raw ? JSON.parse(raw) : {};
    ilce = s.ilce ?? null;
    dark = s.theme === 'dark';
  } catch {
    /* ayar okunamazsa tüm Ordu */
  }
  const place = ilce ? DISTRICTS[ilce] ?? 'Ordu' : 'Ordu';
  try {
    const r = await fetch(`https://orduhaber-99edd.web.app/api/manset${ilce ? `?ilce=${ilce}` : ''}`);
    const j = (await r.json()) as { items: WidgetItem[] };
    return { items: j.items ?? [], place: dark ? `${place}` : place };
  } catch {
    return { items: [], place };
  }
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED': {
      props.renderWidget(<HeadlinesWidget items={[]} place="Ordu" />);
      const { items, place } = await load();
      props.renderWidget(<HeadlinesWidget items={items} place={place} />);
      break;
    }
    default:
      break;
  }
}
