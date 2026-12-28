import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GroupCards } from '@/components/group-cards';
import { ChevronIcon } from '@/components/icons';
import { Avatar, Card, Money, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import type { HouseholdSummary } from '@/lib/api';
import { formatCents } from '@/lib/money';

const SHOWN = 5; // people, or two groups as cards and the rest people
const CARDS = 2;

/** Your friends, groups and trips (everything that isn't your home), waiting-on-you first, then the biggest balances. */
export function friendTabs(households: HouseholdSummary[]) {
  const tabs = households.filter((h) => h.kind === 'group').sort((a, b) =>
    Number((b.to_confirm_cents ?? 0) > 0) - Number((a.to_confirm_cents ?? 0) > 0) || Math.abs(b.balance.net_cents) - Math.abs(a.balance.net_cents));
  return { tabs, net: tabs.reduce((s, h) => s + h.balance.net_cents, 0), waiting: tabs.find((h) => (h.to_confirm_cents ?? 0) > 0) };
}

/** A friend's name for a one-on-one, the group's name otherwise. */
export const tabName = (h: HouseholdSummary) => (h.member_count === 2 ? h.people?.[0] ?? h.name : h.name);

/**
 * Home, beyond your home: where you stand with friends, groups and trips, the
 * biggest balances first, plus anything marked paid that's waiting on you.
 * Groups come first, as cards. `bare` leaves out the heading and total, for a
 * card that already has them. `bleed` is the page's side padding on a phone.
 */
export function FriendsAndTrips({ households, bare, bleed }: { households: HouseholdSummary[]; bare?: boolean; bleed?: number }) {
  const { tabs, net: across } = friendTabs(households);
  if (tabs.length === 0) return null;
  const groups = tabs.filter((h) => h.member_count !== 2);
  const shown = tabs.filter((h) => h.member_count === 2).slice(0, groups.length ? SHOWN - CARDS : SHOWN);

  const rows = (
    <>
      {shown.map((h, i) => {
        const name = tabName(h);
        const net = h.balance.net_cents;
        const waiting = h.to_confirm_cents ?? 0;
        const sub = waiting > 0 ? `${formatCents(waiting)} marked paid · confirm?`
          : net > 0 ? `${name} owes you` : net < 0 ? `You owe ${name}` : 'Square';
        return (
          <Pressable key={h.id} accessibilityRole="link"
            accessibilityLabel={`${name}. ${sub}${net ? ` ${formatCents(Math.abs(net))}` : ''}`}
            onPress={() => router.push(`/group/${h.id}` as Href)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, opacity: pressed ? 0.7 : 1,
              borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline })}>
            <Avatar name={name} index={i + 1} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="strong" numberOfLines={1} style={{ fontSize: 15 }}>{name}</T>
              <T v="small" numberOfLines={1} style={waiting > 0 ? { color: HT.color.brand, fontFamily: HT.font.bold } : undefined}>{sub}</T>
            </View>
            {net !== 0 ? <Money cents={Math.abs(net)} size={16} color={net > 0 ? HT.color.owedToYou : HT.color.youOwe} /> : <T v="small">$0</T>}
            <ChevronIcon size={16} color={HT.color.muted} />
          </Pressable>
        );
      })}
    </>
  );
  if (bare) {
    return (
      <View style={{ gap: 6 }}>
        {groups.length ? <GroupCards groups={groups.slice(0, CARDS)} layout="fill" /> : null}
        {rows}
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>Trips & friends</T>
        <Pressable accessibilityRole="link" accessibilityLabel={`All ${tabs.length} friends and groups`} onPress={() => router.push('/groups' as Href)} hitSlop={8}>
          <T v="strong" style={{ color: HT.color.brand, fontSize: 14 }}>All {tabs.length} ›</T>
        </Pressable>
      </View>
      {groups.length ? <GroupCards groups={groups} layout="swipe" bleed={bleed} /> : null}
      {shown.length ? <Card style={{ paddingVertical: 4 }}>{rows}</Card> : null}
      {tabs.length > 1 ? (
        <T v="small" style={{ paddingHorizontal: 4 }}>
          Across them all: {across === 0 ? 'square' : across > 0 ? `you're owed ${formatCents(across)}` : `you owe ${formatCents(-across)}`}
        </T>
      ) : null}
    </View>
  );
}
