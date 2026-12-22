import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GroupIcon } from '@/components/group-icons';
import { ChevronIcon } from '@/components/icons';
import { Avatar, Card, Money, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import type { HouseholdSummary } from '@/lib/api';
import { formatCents } from '@/lib/money';

const SHOWN = 5;

/**
 * Home, beyond your home: where you stand with friends, groups and trips, the
 * biggest balances first, plus anything marked paid that's waiting on you.
 */
export function FriendsAndTrips({ households, tiles }: { households: HouseholdSummary[]; tiles?: boolean }) {
  const tabs = households.filter((h) => h.kind === 'group');
  if (tabs.length === 0) return null;
  const sorted = [...tabs].sort((a, b) =>
    Number((b.to_confirm_cents ?? 0) > 0) - Number((a.to_confirm_cents ?? 0) > 0) || Math.abs(b.balance.net_cents) - Math.abs(a.balance.net_cents));
  const shown = sorted.slice(0, SHOWN);
  const across = tabs.reduce((s, h) => s + h.balance.net_cents, 0);

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>Friends & trips</T>
        <Pressable accessibilityRole="link" accessibilityLabel={`All ${tabs.length} friends and groups`} onPress={() => router.push('/groups' as Href)} hitSlop={8}>
          <T v="strong" style={{ color: HT.color.brand, fontSize: 14 }}>All {tabs.length} ›</T>
        </Pressable>
      </View>
      <Card style={tiles ? { paddingVertical: 6, paddingHorizontal: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 4 } : { paddingVertical: 4 }}>
        {shown.map((h, i) => {
          const one = h.member_count === 2;
          const name = one ? h.people?.[0] ?? h.name : h.name;
          const net = h.balance.net_cents;
          const waiting = h.to_confirm_cents ?? 0;
          const sub = waiting > 0 ? `${formatCents(waiting)} marked paid · confirm?`
            : one ? (net > 0 ? `${name} owes you` : net < 0 ? `You owe ${name}` : 'Square')
            : `${h.member_count} people · ${net > 0 ? "you're owed" : net < 0 ? 'you owe' : 'square'}`;
          return (
            <Pressable key={h.id} accessibilityRole="link"
              accessibilityLabel={`${name}. ${sub}${net ? ` ${formatCents(Math.abs(net))}` : ''}`}
              onPress={() => router.push(`/group/${h.id}` as Href)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, opacity: pressed ? 0.7 : 1,
                ...(tiles
                  ? { flexBasis: 300, flexGrow: 1, paddingHorizontal: 12, borderRadius: 14 }
                  : { borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline }) })}>
              {one ? <Avatar name={name} index={i + 1} size={36} /> : (
                <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: HT.color.brandTint }}>
                  <GroupIcon size={20} color={HT.color.brand} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="strong" numberOfLines={1} style={{ fontSize: 15 }}>{name}</T>
                <T v="small" numberOfLines={1} style={waiting > 0 ? { color: HT.color.brand, fontFamily: HT.font.bold } : undefined}>{sub}</T>
              </View>
              {net !== 0 ? <Money cents={Math.abs(net)} size={16} color={net > 0 ? HT.color.owedToYou : HT.color.youOwe} /> : <T v="small">$0</T>}
              <ChevronIcon size={16} color={HT.color.muted} />
            </Pressable>
          );
        })}
      </Card>
      {tabs.length > 1 ? (
        <T v="small" style={{ paddingHorizontal: 4 }}>
          Across them all: {across === 0 ? 'square' : across > 0 ? `you're owed ${formatCents(across)}` : `you owe ${formatCents(-across)}`}
        </T>
      ) : null}
    </View>
  );
}
