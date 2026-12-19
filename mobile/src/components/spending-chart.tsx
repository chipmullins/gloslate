import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { formatCents } from '@/lib/money';

export type Insights = {
  months: { month: string; label: string; by_category: Record<string, number>; everyday_cents: number; bills_cents: number; mine_cents: number }[];
  categories: { key: string; label: string }[];
  headline: { text: string; percent: number } | null;
};

// Category colors in a fixed order (never by rank), checked for color-blind
// separation and contrast on the light and dark card surfaces. None of them is
// the glow, owed-to-you or you-owe color, which carry meaning elsewhere.
const LIGHT = ['#2F7ED8', '#00A88A', '#8C55C9', '#E0609B'];
const DARK = ['#4A92E6', '#14B596', '#9A6BD8', '#E2669D'];
const PLOT = 150;

const whole = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`;

/** Everyday spending by month, stacked by category (bills apart, so rent doesn't flatten it). */
export function SpendingChart({ data }: { data: Insights }) {
  const colors = HT.scheme === 'dark' ? DARK : LIGHT;
  const color = (key: string) => colors[data.categories.findIndex((c) => c.key === key) % colors.length];
  const [picked, setPicked] = useState(data.months.length - 1);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.months.map((m) => m.everyday_cents));
  const sel = data.months[Math.min(picked, data.months.length - 1)];
  if (!sel || data.months.every((m) => m.everyday_cents === 0 && m.bills_cents === 0)) return null;

  return (
    <View style={{ gap: 8 }}>
      <T v="heading">Spending</T>
      <Card style={{ gap: 14 }}>
        {data.headline ? <T v="strong" style={{ fontSize: 15.5 }}>{data.headline.text}</T> : <T v="strong">Everyday spending by month</T>}

        {/* Legend: identity never rests on color alone. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
          {data.categories.map((c) => (
            <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(c.key) }} />
              <T v="small" style={{ color: HT.color.ink }}>{c.label}</T>
            </View>
          ))}
        </View>

        {table ? (
          <View accessibilityRole="summary" style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: HT.color.hairline }}>
              <T v="label" style={{ flex: 1.2 }}>Month</T>
              {data.categories.map((c) => <T key={c.key} v="label" numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>{c.label.split(' ')[0]}</T>)}
              <T v="label" style={{ flex: 1, textAlign: 'right' }}>Bills</T>
            </View>
            {data.months.map((m) => (
              <View key={m.month} style={{ flexDirection: 'row', paddingVertical: 6 }}>
                <T v="strong" style={{ flex: 1.2, fontSize: 13.5 }}>{m.label}</T>
                {data.categories.map((c) => <T key={c.key} style={{ flex: 1, textAlign: 'right', fontFamily: HT.font.mono, fontSize: 13.5, color: HT.color.ink }}>{whole(m.by_category[c.key] ?? 0)}</T>)}
                <T style={{ flex: 1, textAlign: 'right', fontFamily: HT.font.mono, fontSize: 13.5, color: HT.color.muted }}>{whole(m.bills_cents)}</T>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: PLOT + 40, borderBottomWidth: 1, borderBottomColor: HT.color.hairline }}>
            {data.months.map((m, i) => {
              const on = m === sel;
              const h = Math.round((m.everyday_cents / max) * PLOT);
              const parts = data.categories.map((c) => ({ key: c.key, cents: m.by_category[c.key] ?? 0 })).filter((p) => p.cents > 0);
              return (
                <Pressable key={m.month} accessibilityRole="button" accessibilityState={{ selected: on }}
                  accessibilityLabel={`${m.label}: ${formatCents(m.everyday_cents)} everyday spending, ${parts.map((p) => `${data.categories.find((c) => c.key === p.key)?.label} ${formatCents(p.cents)}`).join(', ')}`}
                  onPress={() => setPicked(i)} onHoverIn={() => setPicked(i)}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                  <T v="small" style={{ color: on ? HT.color.ink : HT.color.muted, fontFamily: HT.font.mono, fontSize: 11.5, marginBottom: 4 }}>
                    {m.everyday_cents ? whole(m.everyday_cents) : ''}
                  </T>
                  {/* Bottom-up in the fixed category order, 2px gaps between pieces, rounded top only. */}
                  <View style={{ width: '62%', maxWidth: 44, height: Math.max(h, m.everyday_cents ? 4 : 0), gap: 2, flexDirection: 'column-reverse', opacity: on ? 1 : 0.55 }}>
                    {parts.map((p, j) => (
                      <View key={p.key} style={{ flexGrow: p.cents, flexBasis: 0, minHeight: 2, backgroundColor: color(p.key),
                        borderTopLeftRadius: j === parts.length - 1 ? 4 : 0, borderTopRightRadius: j === parts.length - 1 ? 4 : 0 }} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        {!table ? (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: -8 }}>
            {data.months.map((m) => <T key={m.month} v="small" style={{ flex: 1, textAlign: 'center', color: m === sel ? HT.color.ink : HT.color.muted }}>{m.label}</T>)}
          </View>
        ) : null}

        {/* The picked month (tap or hover a bar). */}
        {!table ? (
          <View style={{ gap: 6, paddingTop: 4, borderTopWidth: 1, borderTopColor: HT.color.hairline }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 }}>
              <T v="strong">{new Date(`${sel.month}-15`).toLocaleString('en-US', { month: 'long', year: 'numeric' })}</T>
              <T style={{ fontFamily: HT.font.monoBold, color: HT.color.ink }}>{formatCents(sel.everyday_cents)}</T>
            </View>
            {data.categories.map((c) => (
              <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color(c.key) }} />
                <T v="small" style={{ flex: 1, color: HT.color.ink }}>{c.label}</T>
                <T v="small" style={{ fontFamily: HT.font.mono, color: HT.color.ink }}>{formatCents(sel.by_category[c.key] ?? 0)}</T>
              </View>
            ))}
            <T v="small">Bills (rent, utilities, internet) {formatCents(sel.bills_cents)} · your share of everything {formatCents(sel.mine_cents)}</T>
          </View>
        ) : null}

        <Pressable accessibilityRole="button" onPress={() => setTable((t) => !t)} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
          <T v="strong" style={{ fontSize: 13, color: HT.color.brand }}>{table ? 'Show the chart' : 'Show as a table'}</T>
        </Pressable>
      </Card>
    </View>
  );
}
