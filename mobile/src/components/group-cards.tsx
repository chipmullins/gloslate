import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';

import { PlusIcon } from '@/components/icons';
import { Avatar, Card, Money, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import type { HouseholdSummary } from '@/lib/api';
import { formatCents } from '@/lib/money';

const FACES = 4;

/** Overlapping faces of the other people in a group. */
function Faces({ group }: { group: HouseholdSummary }) {
  const names = (group.people ?? []).slice(0, FACES);
  const more = group.member_count - 1 - names.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {names.map((n, i) => (
        <View key={`${n}${i}`} style={{ marginLeft: i ? -9 : 0, borderRadius: 17, borderWidth: 2, borderColor: '#35203F' }}>
          <Avatar name={n} index={i + 1} size={30} />
        </View>
      ))}
      {more > 0 ? <T v="small" style={{ color: HT.color.darkCardMuted, marginLeft: 8 }}>+{more}</T> : null}
    </View>
  );
}

/** A group or trip as a card: who's in it, where you stand, and anything waiting on you. */
function GroupCard({ group, width }: { group: HouseholdSummary; width?: number }) {
  const net = group.balance.net_cents;
  const waiting = group.to_confirm_cents ?? 0;
  const words = net > 0 ? "You're owed" : net < 0 ? 'You owe' : 'All square';
  return (
    <Pressable accessibilityRole="link"
      accessibilityLabel={`${group.name}, ${group.member_count} people. ${words}${net ? ` ${formatCents(Math.abs(net))}` : ''}${waiting ? `. ${formatCents(waiting)} marked paid, waiting for you to confirm` : ''}`}
      onPress={() => router.push(`/group/${group.id}` as Href)}
      style={({ pressed }) => ({ ...(width ? { width } : { flex: 1, minWidth: 0 }), opacity: pressed ? 0.85 : 1 })}>
      <Card dark style={{ flexGrow: 1, gap: 12, padding: 18 }}>
        <Faces group={group} />
        <View>
          <T numberOfLines={1} style={{ fontFamily: HT.font.display, fontSize: 18, color: HT.color.onDarkText }}>{group.name}</T>
          <T v="small" style={{ color: waiting ? HT.color.onDarkText : HT.color.darkCardMuted }}>
            {waiting ? `Confirm ${formatCents(waiting)}` : `${group.member_count} people`}
          </T>
        </View>
        <View style={{ marginTop: 'auto' }}>
          <T v="small" style={{ color: HT.color.darkCardMuted }}>{words}</T>
          {net !== 0 ? <Money cents={Math.abs(net)} size={24} color={net > 0 ? HT.color.onDarkOwed : HT.color.onDarkOwe} />
            : <T style={{ fontFamily: HT.font.display, fontSize: 20, lineHeight: 30, color: HT.color.onDarkText }}>Clean slate</T>}
        </View>
      </Card>
    </Pressable>
  );
}

function NewGroupCard({ width }: { width: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="New group. Trips, dinners, anything shared" onPress={() => router.push('/group/new' as Href)}
      style={({ pressed }) => ({ width, minHeight: 124, borderRadius: HT.radius.card, borderWidth: 1.5, borderStyle: 'dashed', borderColor: HT.color.chipBorder,
        alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}>
      <PlusIcon size={20} color={HT.color.brand} />
      <T v="strong" style={{ color: HT.color.brand }}>New group</T>
      <T v="small">Trips, dinners, anything</T>
    </Pressable>
  );
}

const CARD = 196;

/**
 * Groups and trips as cards. They share the width when there's room (`fill`),
 * wrap on a wide page, and swipe sideways on a phone (`bleed` is the page's
 * side padding, so cards slide off the edge instead of stopping short).
 */
export function GroupCards({ groups, layout, bleed = 0, addNew }: {
  groups: HouseholdSummary[]; layout: 'fill' | 'wrap' | 'swipe'; bleed?: number; addNew?: boolean;
}) {
  const add = addNew ? <NewGroupCard width={CARD} /> : null;
  if (layout === 'fill') return <View style={{ flexDirection: 'row', gap: 12 }}>{groups.map((g) => <GroupCard key={g.id} group={g} />)}</View>;
  const cards = <>{groups.map((g) => <GroupCard key={g.id} group={g} width={layout === 'wrap' ? 228 : CARD} />)}{add}</>;
  if (layout === 'wrap') return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{cards}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -bleed }} contentContainerStyle={{ gap: 12, paddingHorizontal: bleed }}>
      {cards}
    </ScrollView>
  );
}
