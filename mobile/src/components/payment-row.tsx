import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Money, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import type { Expense, Member, PaymentLogRow } from '@/lib/api';
import { formatCents } from '@/lib/money';

const METHOD: Record<string, string> = { venmo: 'Venmo', cashapp: 'Cash App', zelle: 'Zelle', cash: 'Cash', other: 'Other', forgiven: 'Forgiven' };

/** A payment's day on this device's calendar, as YYYY-MM-DD, so it sorts with expenses' spent_on. */
export function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export type LedgerItem = { kind: 'expense'; e: Expense } | { kind: 'payment'; p: PaymentLogRow };

/** Expenses and payments in one list, newest first: by day, then by when each was recorded. */
export function mergeLedger(expenses: Expense[], payments: PaymentLogRow[], oldestDay?: string | null): LedgerItem[] {
  const rows: { day: string; at: string; item: LedgerItem }[] = [
    ...expenses.map((e) => ({ day: e.spent_on, at: e.created_at, item: { kind: 'expense' as const, e } })),
    ...payments.filter((p) => !oldestDay || localDay(p.marked_at) >= oldestDay)
      .map((p) => ({ day: localDay(p.marked_at), at: p.marked_at, item: { kind: 'payment' as const, p } })),
  ];
  return rows.sort((a, b) => (a.day !== b.day ? (a.day < b.day ? 1 : -1) : a.at < b.at ? 1 : -1)).map((r) => r.item);
}

function Arrow({ out, color }: { out: boolean; color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
      {out ? <><Path d="M7 17L17 7" /><Path d="M8 7h9v9" /></> : <><Path d="M17 7L7 17" /><Path d="M16 17H7V8" /></>}
    </Svg>
  );
}
function Check({ color, size = 20 }: { color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
}

/**
 * A payment in the ledger: "You paid Coleman $25.00" with how it went, and where the slate stood right
 * after it (worked out on the server by replaying the ledger). A payment that left you at $0 is a clean slate.
 */
export function PaymentRow({ p, members, onPress, last }: { p: PaymentLogRow; members: Member[]; onPress: () => void; last?: boolean }) {
  const other = members.find((m) => m.id === p.other_member_id)?.first_name ?? 'Former member';
  const amount = formatCents(p.amount_cents);
  const title = p.you_sent ? `You paid ${other} ${amount}` : `${other} paid you ${amount}`;
  const status = p.status === 'confirmed' ? 'confirmed' : p.status === 'disputed' ? 'questioned' : p.you_sent ? `waiting on ${other}` : 'confirm it';
  const sub = [shortDay(p.marked_at), METHOD[p.method] ?? 'Other', status].join(' · ');
  const slate = p.slate_after_cents;
  const clean = slate === 0 && p.status !== 'disputed';
  const tab = p.slate_scope === 'tab';
  // The name is already in the title, so the right side stays short: "You owe $47.05" / "Owes you $12.00".
  const words = slate == null ? null : slate > 0 ? (tab ? "You're owed" : 'Owes you') : slate < 0 ? 'You owe' : null;
  const color = slate && slate > 0 ? HT.color.owedToYou : HT.color.youOwe;
  const label = p.status === 'pending' ? 'WHEN CONFIRMED' : 'SLATE AFTER';
  const tile = clean ? { bg: HT.color.ink, icon: <Check color={HT.color.ground} /> }
    : p.you_sent ? { bg: HT.color.brandTint, icon: <Arrow out color={HT.color.brand} /> }
      : { bg: HT.color.owedTint, icon: <Arrow out={false} color={HT.color.owedToYou} /> };
  const after = slate ? `, after this ${slate > 0 ? (tab ? "you're owed" : `${other} owes you`) : `you owe${tab ? '' : ` ${other}`}`} ${formatCents(Math.abs(slate))}` : '';
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      accessibilityLabel={`${title}, ${sub}${clean ? ', clean slate' : after}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10,
        borderBottomWidth: last ? 0 : 1, borderBottomColor: HT.color.hairline, opacity: pressed ? 0.6 : 1 })}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ width: 42, height: 42, borderRadius: HT.radius.tile, backgroundColor: tile.bg, alignItems: 'center', justifyContent: 'center' }}>
        {tile.icon}
      </View>
      <View style={{ flex: 1 }}>
        <T v="strong" numberOfLines={2}>{title}</T>
        <T v="small" numberOfLines={2}>{sub}</T>
      </View>
      {clean ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: HT.color.owedTint }}>
          <Check color={HT.color.owedToYou} size={13} />
          <T style={{ fontFamily: HT.font.bold, fontSize: 12.5, color: HT.color.owedToYou }}>Clean slate</T>
        </View>
      ) : words && slate ? (
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <T style={{ fontFamily: HT.font.label, fontSize: 10, letterSpacing: 1.2, color: HT.color.muted }}>{label}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
            <T v="small" style={{ fontFamily: HT.font.bold, fontSize: 12, color }}>{words}</T>
            <Money cents={Math.abs(slate)} color={color} />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

function shortDay(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
