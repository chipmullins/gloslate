import { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Svg, { G, Path, Polygon } from 'react-native-svg';

import { Avatar, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { formatCents } from '@/lib/money';

/** Per person, from GET /v1/households/:id (who_paid). */
export type WhoPaidRow = {
  member_id: string; paid_cents: number; share_cents: number; net_cents: number;
  items: { expense_id: string; description: string; cents: number; spent_on: string }[]; more_items: number;
};
export type Transfer = { from_member_id: string; to_member_id: string; cents: number };
type Person = { id: string; name: string; index: number; photo?: string | null; you: boolean };

const short = (c: number) => (c % 100 === 0 ? `$${(c / 100).toLocaleString('en-US')}` : formatCents(c));
const standing = (net: number, you: boolean) =>
  net > 0 ? `${you ? 'You get' : 'gets'} back ${short(net)}` : net < 0 ? `${you ? 'You owe' : 'owes'} ${short(-net)}` : you ? "You're square" : 'square';

/** Where each circle sits, as fractions of the box: a pair side by side, three as a triangle, more around an oval. */
function spots(n: number, compact?: boolean): [number, number][] {
  if (n <= 1) return [[0.5, 0.5]];
  if (n === 2) return [[0.24, 0.52], [0.76, 0.52]];
  if (n === 3) return [[0.5, 0.24], [0.2, 0.7], [0.8, 0.7]];
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [0.5 + (compact ? 0.36 : 0.38) * Math.cos(a), (compact ? 0.53 : 0.5) + (compact ? 0.29 : 0.33) * Math.sin(a)] as [number, number];
  });
}

/**
 * The settle-up map: everyone as a circle sized by what they paid, and an
 * arrow for each payment that settles the group (thicker = more money).
 * Drawn on a night surface; `compact` for phones.
 */
export function SettleMap({ rows, plan, people, compact, height }: {
  rows: WhoPaidRow[]; plan: Transfer[]; people: Person[]; compact?: boolean; height?: number;
}) {
  const [w, setW] = useState(0);
  const H = height ?? (compact ? 300 : 420);
  const shown = people.filter((p) => rows.some((r) => r.member_id === p.id));
  const byId = new Map(rows.map((r) => [r.member_id, r]));
  const maxPaid = Math.max(1, ...rows.map((r) => r.paid_cents));
  const maxMove = Math.max(1, ...plan.map((t) => t.cents));
  const n = shown.length;
  const big = (compact ? 40 : 62) * (n > 3 ? 0.72 : 1);
  const at = spots(n, compact);
  const nodes = new Map(shown.map((p, i) => {
    const r = big * (0.55 + 0.45 * Math.sqrt((byId.get(p.id)?.paid_cents ?? 0) / maxPaid));
    return [p.id, { p, x: at[i][0] * w, y: at[i][1] * H, r }];
  }));
  const label = shown.map((p) => `${p.you ? 'You' : p.name} paid ${formatCents(byId.get(p.id)?.paid_cents ?? 0)}`).join(', ');
  const moves = plan.map((t) => `${nodes.get(t.from_member_id)?.p.name ?? 'Someone'} pays ${nodes.get(t.to_member_id)?.p.name ?? 'someone'} ${formatCents(t.cents)}`).join(', ');

  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height: H, width: '100%' }}
      accessible accessibilityRole="image" accessibilityLabel={`${label}. ${plan.length ? `To settle: ${moves}.` : 'Everyone is square.'}`}>
      {w > 0 ? (
        <>
          <Svg width={w} height={H} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
            {plan.map((t) => {
              const a = nodes.get(t.from_member_id), b = nodes.get(t.to_member_id);
              if (!a || !b) return null;
              const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
              const sx = a.x + ux * (a.r + 6), sy = a.y + uy * (a.r + 6);
              const ex = b.x - ux * (b.r + 8), ey = b.y - uy * (b.r + 8);
              const bow = Math.min(60, d * 0.16);
              const cx = (sx + ex) / 2 - uy * bow, cy = (sy + ey) / 2 + ux * bow;
              const sw = 2.5 + (compact ? 4.5 : 6) * (t.cents / maxMove);
              const tl = Math.hypot(ex - cx, ey - cy) || 1, tx = (ex - cx) / tl, ty = (ey - cy) / tl;
              const L = 7 + sw * 1.4, bx = ex - tx * L, by = ey - ty * L;
              const mine = nodes.get(t.from_member_id)?.p.you || nodes.get(t.to_member_id)?.p.you;
              const op = mine ? 1 : 0.6;
              return (
                <G key={`${t.from_member_id}-${t.to_member_id}`}>
                  <Path d={`M ${sx} ${sy} Q ${cx} ${cy} ${bx} ${by}`} stroke={HT.color.glow} strokeOpacity={op} strokeWidth={sw} strokeLinecap="round" fill="none" />
                  <Polygon points={`${ex},${ey} ${bx - ty * L * 0.7},${by + tx * L * 0.7} ${bx + ty * L * 0.7},${by - tx * L * 0.7}`} fill={HT.color.glow} fillOpacity={op} />
                </G>
              );
            })}
          </Svg>

          {plan.map((t) => {
            const a = nodes.get(t.from_member_id), b = nodes.get(t.to_member_id);
            if (!a || !b) return null;
            const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, bow = Math.min(60, d * 0.16);
            const text = short(t.cents), pw = text.length * 8 + 22;
            // On a short arrow the tag would cover it: move the tag off to the outside of the curve.
            const visible = d - a.r - b.r;
            const push = visible < pw + 30 ? 0.5 * bow + 24 : 0.5 * bow;
            const mx = (a.x + b.x) / 2 - (dy / d) * push, my = (a.y + b.y) / 2 + (dx / d) * push;
            const mine = a.p.you || b.p.you;
            return (
              <View key={`l-${t.from_member_id}-${t.to_member_id}`} pointerEvents="none"
                style={{ position: 'absolute', left: Math.max(4, Math.min(w - pw - 4, mx - pw / 2)), top: my - 13, width: pw, height: 26, borderRadius: 13,
                  alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? HT.color.glow : '#2A1A33',
                  borderWidth: mine ? 0 : 1, borderColor: `${HT.color.glow}88` }}>
                <T style={{ fontFamily: HT.font.monoBold, fontSize: 12.5, color: mine ? '#241A23' : '#FFD08A' }}>{text}</T>
              </View>
            );
          })}

          {[...nodes.values()].map(({ p, x, y, r }) => {
            const row = byId.get(p.id);
            const lw = compact ? 120 : 160;
            const top = y < H * 0.3; // the top circle: label beside it (above it on a phone)
            const above = top && !compact;
            const overhead = top && compact;
            return (
              <View key={p.id} pointerEvents="none">
                <View style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r,
                  shadowColor: HT.color.glow, shadowOpacity: p.you ? 0.35 : 0, shadowRadius: 18, borderWidth: 5, borderColor: '#FFFFFF14' }}>
                  <Avatar name={p.name} index={p.index} photo={p.photo} size={r * 2 - 10} />
                </View>
                <View style={{ position: 'absolute', width: lw, alignItems: above ? 'flex-start' : 'center',
                  left: above ? Math.min(w - lw, x + r + 8) : Math.max(0, Math.min(w - lw, x - lw / 2)),
                  top: above ? y - 22 : overhead ? y - r - 42 : y + r + 6 }}>
                  <T numberOfLines={1} style={{ fontFamily: HT.font.bold, fontSize: compact ? 12.5 : 14.5, color: HT.color.onDarkText }}>
                    {p.you ? 'You' : p.name} <T style={{ fontFamily: HT.font.medium, fontSize: compact ? 12 : 13.5, color: HT.color.darkCardMuted }}>{compact ? '· ' : 'paid '}{short(row?.paid_cents ?? 0)}</T>
                  </T>
                  <T numberOfLines={1} style={{ fontFamily: HT.font.bold, fontSize: compact ? 11.5 : 12.5,
                    color: (row?.net_cents ?? 0) > 0 ? HT.color.onDarkOwed : (row?.net_cents ?? 0) < 0 ? HT.color.onDarkOwe : HT.color.darkCardMuted }}>
                    {standing(row?.net_cents ?? 0, p.you)}
                  </T>
                </View>
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

/** "You paid for Cabin rental, Breakfast tacos and Parking: $715.25", one line per person. */
export function WhoPaidList({ rows, people }: { rows: WhoPaidRow[]; people: Person[] }) {
  const byId = new Map(rows.map((r) => [r.member_id, r]));
  const shown = people.filter((p) => byId.has(p.id));
  return (
    <View>
      {shown.map((p, i) => {
        const r = byId.get(p.id)!;
        const names = r.items.slice(0, 3).map((x) => x.description);
        const more = r.items.length - names.length + r.more_items;
        const what = names.length === 0 ? 'nothing yet' : more > 0 ? `${names.join(', ')} and ${more} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
        return (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11,
            borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline }}>
            <Avatar name={p.name} index={p.index} photo={p.photo} size={32} />
            <T style={{ flex: 1, fontSize: 14, lineHeight: 19, color: HT.color.ink }}>
              <T v="strong" style={{ fontSize: 14 }}>{p.you ? 'You' : p.name}</T> paid for {what}
            </T>
            <T style={{ fontFamily: HT.font.monoBold, fontSize: 14, color: HT.color.ink }}>{formatCents(r.paid_cents)}</T>
          </View>
        );
      })}
    </View>
  );
}

const SHADES = ['#6B3A63', '#8E5A86', '#B48AAE', '#D3B7CF'];

/**
 * Paid vs. fair share: each person's bar is what they paid, piece by piece; the
 * dashed line is their share of everything. Past the line you get money back.
 */
export function PaidVsShare({ rows, people }: { rows: WhoPaidRow[]; people: Person[] }) {
  const [w, setW] = useState(0);
  const byId = new Map(rows.map((r) => [r.member_id, r]));
  const shown = people.filter((p) => byId.has(p.id));
  const scale = Math.max(1, ...rows.flatMap((r) => [r.paid_cents, r.share_cents]));
  const paymentsMoved = rows.some((r) => r.net_cents !== r.paid_cents - r.share_cents);
  const px = (c: number) => (w * c) / scale;

  return (
    <View style={{ gap: 4 }}>
      {shown.map((p, i) => {
        const r = byId.get(p.id)!;
        const pieces = r.items.slice(0, 3).map((x) => ({ label: x.description, cents: x.cents }));
        const rest = r.paid_cents - pieces.reduce((s, x) => s + x.cents, 0);
        if (rest > 0) pieces.push({ label: 'Everything else', cents: rest });
        const shareX = px(r.share_cents);
        return (
          <View key={p.id} style={{ paddingVertical: 14, gap: 8, borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar name={p.name} index={p.index} photo={p.photo} size={30} />
              <View style={{ flex: 1 }}>
                <T v="strong" style={{ fontSize: 14.5 }}>{p.you ? 'You' : p.name}</T>
                <T v="small">paid {formatCents(r.paid_cents)} · share {formatCents(r.share_cents)}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T v="small">{r.net_cents > 0 ? 'gets back' : r.net_cents < 0 ? 'owes' : 'all square'}</T>
                {r.net_cents !== 0 ? <T style={{ fontFamily: HT.font.monoBold, fontSize: 16, color: r.net_cents > 0 ? HT.color.owedToYou : HT.color.youOwe }}>{formatCents(Math.abs(r.net_cents))}</T> : null}
              </View>
            </View>
            <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 30, justifyContent: 'center' }}
              accessible accessibilityLabel={`${p.you ? 'You' : p.name}: paid ${formatCents(r.paid_cents)}, share ${formatCents(r.share_cents)}`}>
              <View style={{ flexDirection: 'row', gap: 2, height: 24 }}>
                {w > 0 ? pieces.map((x, j) => (
                  <View key={j} style={{ width: Math.max(3, px(x.cents) - 2), backgroundColor: SHADES[Math.min(j, SHADES.length - 1)],
                    borderTopLeftRadius: j === 0 ? 4 : 0, borderBottomLeftRadius: j === 0 ? 4 : 0,
                    borderTopRightRadius: j === pieces.length - 1 ? 4 : 0, borderBottomRightRadius: j === pieces.length - 1 ? 4 : 0,
                    justifyContent: 'center', paddingHorizontal: 8, overflow: 'hidden' }}>
                    {px(x.cents) > 130 ? <T numberOfLines={1} style={{ color: j < 2 ? '#FFFFFF' : HT.color.ink, fontFamily: HT.font.bold, fontSize: 11.5 }}>{x.label} · {short(x.cents)}</T> : null}
                  </View>
                )) : null}
              </View>
              {w > 0 && r.share_cents > 0 ? (
                <View pointerEvents="none" style={{ position: 'absolute', left: Math.min(w - 2, shareX), top: -3, bottom: -3, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: HT.color.ink }} />
              ) : null}
            </View>
          </View>
        );
      })}
      <T v="small" style={{ paddingTop: 6 }}>
        Bars are what each person paid; the dashed line is their share of everything.{paymentsMoved ? ' Where it says gets back or owes, payments already made are counted.' : ''}
      </T>
    </View>
  );
}
