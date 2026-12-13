import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

export type WidgetItem = { id: string; title: string; source: string; ago: string };

const ACCENT = '#6B21A8';

/** Ana ekran widget'ı: son 3 yerel manşet. Habere dokununca uygulamada açılır. */
export function HeadlinesWidget({ items, place, dark }: { items: WidgetItem[]; place: string; dark?: boolean }) {
  const bg = dark ? '#181B21' : '#FFFFFF';
  const text = dark ? '#F2F3F5' : '#15171C';
  const muted = dark ? '#8A909C' : '#7A7F8B';
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: bg, borderRadius: 22, padding: 14, flexDirection: 'column' }}>
      <FlexWidget clickAction="OPEN_APP" style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', marginBottom: 6 }}>
        <FlexWidget style={{ backgroundColor: ACCENT, borderRadius: 8, width: 24, height: 24, justifyContent: 'center', alignItems: 'center', marginRight: 8 }}>
          <TextWidget text="OH" style={{ fontSize: 11, color: '#FFFFFF', fontWeight: '700' }} />
        </FlexWidget>
        <TextWidget text={`Ordu Haber · ${place}`} style={{ fontSize: 14, color: text, fontWeight: '700' }} />
      </FlexWidget>
      {items.length === 0 ? (
        <TextWidget text="Haberler yükleniyor…" style={{ fontSize: 13, color: muted }} />
      ) : (
        items.slice(0, 3).map((a) => (
          <FlexWidget
            key={a.id}
            clickAction="OPEN_URI"
            clickActionData={{ uri: `orduhaber://haber/${a.id}` }}
            style={{ width: 'match_parent', paddingVertical: 5, flexDirection: 'column' }}
          >
            <TextWidget text={a.title} maxLines={2} truncate="END" style={{ fontSize: 14, color: text, fontWeight: '600' }} />
            <TextWidget text={`${a.source} · ${a.ago}`} style={{ fontSize: 11, color: muted }} />
          </FlexWidget>
        ))
      )}
    </FlexWidget>
  );
}
