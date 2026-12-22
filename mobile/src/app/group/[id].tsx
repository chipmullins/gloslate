import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useContext, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FullScreenLoader } from '@/components/bunny-loader';
import { OutboxBanner } from '@/components/outbox-banner';
import { ConfirmPayments } from '@/components/confirm-payments';
import { ExpenseRow } from '@/components/expense-row';
import { ArrowIcon } from '@/components/group-icons';
import { PlusIcon, ShareIcon } from '@/components/icons';
import { PaidVsShare, SettleMap, WhoPaidList } from '@/components/settle-map';
import { Avatar, Button, Card, ErrorNote, Money, PageHeader, PageNav, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useLayout } from '@/hooks/use-layout';
import { useLive } from '@/lib/live';
import { api, ApiError, type Expense, type Payment, type Transfer } from '@/lib/api';
import { formatCents } from '@/lib/money';
import { shareLink } from '@/lib/share';
import { goBack } from '@/lib/nav';
import { useSession } from '@/lib/session';
import { markDemo } from '@/lib/demo-progress';

/** One group: where you stand, the fewest payments to settle everyone, and what's been spent. */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { home: group, reload, error: loadError } = useHousehold(id);
  const { refresh } = useSession();
  const { wide, gutter, desktop } = useLayout();
  const topNav = useContext(PageNav);
  const [items, setItems] = useState<Expense[] | null>(null);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pending, setPending] = useState<Payment[]>([]);
  const [view, setView] = useState<'map' | 'chart'>('map');

  const loadPending = useCallback(() => {
    api<{ data: Payment[] }>(`/v1/households/${id}/payments?status=pending`).then((r) => setPending(r.data)).catch(() => {});
  }, [id]);
  const loadItems = useCallback(() => {
    api<{ data: Expense[] }>(`/v1/households/${id}/expenses?limit=100`).then((r) => setItems(r.data)).catch(() => setItems((cur) => cur ?? []));
  }, [id]);
  useFocusEffect(useCallback(() => { loadItems(); loadPending(); }, [loadItems, loadPending]));
  useLive(() => { reload(); loadItems(); loadPending(); });

  if (!group) {
    if (!loadError) return <FullScreenLoader label="Opening the group" />;
    return <SafeAreaView style={{ flex: 1, backgroundColor: HT.color.ground }}><ErrorNote message={loadError} /></SafeAreaView>;
  }

  const byId = new Map(group.members.map((m, i) => [m.id, { ...m, index: i }]));
  const me = group.me;
  const nameOf = (mid: string) => (mid === me.id ? 'You' : byId.get(mid)?.first_name ?? 'Former member');
  const net = group.balance.net_cents;
  const plan = group.settle_plan;
  const mine = plan.filter((t) => t.from_member_id === me.id || t.to_member_id === me.id);
  const others = plan.filter((t) => !mine.includes(t));

  async function addPerson() {
    const name = newName.trim();
    if (!name) return;
    setError(null);
    try {
      await api(`/v1/households/${id}/members`, { body: { display_name: name } });
      setNewName('');
      setAdding(false);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't add them.");
    }
  }

  async function invite(memberId: string) {
    try {
      const res = await api<{ data: { url: string; message: string } }>(`/v1/households/${id}/invites`, { body: { member_id: memberId } });
      await shareLink(res.data.message, res.data.url);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't make an invite link.");
    }
  }

  const openTransfer = (t: Transfer) =>
    router.push(`/group/settle?hid=${id}&from=${t.from_member_id}&to=${t.to_member_id}` as Href);

  const waitingOn = (t: Transfer) => pending.filter((p) => p.from_member_id === t.from_member_id && p.to_member_id === t.to_member_id)
    .reduce((sum, p) => sum + p.amount_cents, 0);

  const transferRow = (t: Transfer, i: number, list: Transfer[], tappable: boolean) => {
    const youPay = t.from_member_id === me.id;
    const color = !tappable ? HT.color.ink : youPay ? HT.color.youOwe : HT.color.owedToYou;
    const label = `${nameOf(t.from_member_id)} ${youPay ? 'pay' : 'pays'} ${t.to_member_id === me.id ? 'you' : nameOf(t.to_member_id)} ${formatCents(t.cents)}`;
    return (
      <Pressable key={`${t.from_member_id}-${t.to_member_id}`} disabled={!tappable} accessibilityRole={tappable ? 'button' : 'text'} accessibilityLabel={label}
        onPress={() => openTransfer(t)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, opacity: pressed ? 0.7 : 1,
          borderBottomWidth: i < list.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline })}>
        <Avatar photo={byId.get(t.from_member_id)?.photo_url} name={byId.get(t.from_member_id)?.first_name ?? '?'} index={byId.get(t.from_member_id)?.index} size={34} />
        <ArrowIcon />
        <Avatar photo={byId.get(t.to_member_id)?.photo_url} name={byId.get(t.to_member_id)?.first_name ?? '?'} index={byId.get(t.to_member_id)?.index} size={34} />
        <View style={{ flex: 1 }}>
          <T v="strong" numberOfLines={2}>
            {nameOf(t.from_member_id)} {youPay ? 'pay' : 'pays'} {t.to_member_id === me.id ? 'you' : nameOf(t.to_member_id)}
          </T>
          {waitingOn(t) > 0 ? (
            <T v="small" style={{ color: HT.color.brand }}>
              {t.to_member_id === me.id ? `${formatCents(waitingOn(t))} marked paid` : `${formatCents(waitingOn(t))} waiting on ${nameOf(t.to_member_id)}`}
            </T>
          ) : null}
        </View>
        <Money cents={t.cents} size={16} color={color} />
      </Pressable>
    );
  };

  // A one-on-one: one tap to add something you bought just for them.
  const current = group.members.filter((m) => !m.former);
  const friend = current.length === 2 ? current.find((m) => m.id !== me.id) ?? null : null;

  const summary = (
    <Card dark style={{ gap: 6, paddingVertical: 22 }}>
      <T v="strong" style={{ color: HT.color.darkCardMuted }}>{net === 0 ? "You're all settled" : net > 0 ? "You're owed" : 'You owe'}</T>
      <Money cents={Math.abs(net)} size={44} color={net > 0 ? HT.color.onDarkOwed : net < 0 ? HT.color.onDarkOwe : '#FFFFFF'} />
      <T v="small" style={{ color: HT.color.darkCardMuted }}>
        {formatCents(group.total_spent_cents)} spent · {group.members.filter((m) => !m.former).length} people
      </T>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 8, marginTop: 10 }}>
        <Button kind="onDark" title="Add what you paid" icon={<PlusIcon size={16} color="#FFFFFF" />} onPress={() => router.push(`/add?hid=${id}` as Href)} style={wide ? { flex: 1 } : undefined} />
        {friend ? (
          <Button kind="onDark" title={`Paid for ${friend.first_name}`} accessibilityLabel={`Add something you paid for ${friend.first_name}. They owe all of it.`}
            onPress={() => router.push(`/add?hid=${id}&for=${friend.id}` as Href)} style={wide ? { flex: 1 } : undefined} />
        ) : null}
      </View>
    </Card>
  );

  const settle = (
    <View style={{ gap: 8 }}>
      <OutboxBanner householdId={group.id} />
      <View style={{ marginBottom: pending.some((p) => p.can_confirm) ? 8 : 0 }}><ConfirmPayments payments={pending} nameOf={(mid) => byId.get(mid)?.first_name ?? 'Someone'} oneOnOne={group.members.filter((m) => !m.former).length === 2} onDone={() => { reload(); loadPending(); }} /></View>
      <T v="heading">Settle up</T>
      <Card style={{ paddingVertical: 4 }}>
        {plan.length === 0 ? (
          <T v="muted" style={{ paddingVertical: 16, textAlign: 'center' }}>{items?.length ? 'Everyone is even.' : 'Add what people paid and the plan shows up here.'}</T>
        ) : (
          <>
            {mine.map((t, i) => transferRow(t, i, mine, true))}
            {mine.length && others.length ? <View style={{ height: 1, backgroundColor: HT.color.hairline }} /> : null}
            {others.map((t, i) => transferRow(t, i, others, false))}
          </>
        )}
      </Card>
      {plan.length > 0 ? <T v="small">The fewest payments that settle everyone. Gloslate never moves money: pay in Venmo, Cash App or Zelle, then mark it paid.</T> : null}
    </View>
  );

  const people = (
    <View style={{ gap: 8 }}>
      <T v="heading">People</T>
      <Card style={{ paddingVertical: 4 }}>
        {group.members.filter((m) => !m.former).map((m, i, list) => (
          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: i < list.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline }}>
            <Avatar photo={m.photo_url} name={m.first_name} index={byId.get(m.id)?.index} size={34} />
            <T v="strong" style={{ flex: 1 }}>{m.you ? `${m.first_name} (you)` : m.display_name}</T>
            {m.placeholder ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Send ${m.first_name} a link to join`} onPress={() => invite(m.id)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 10, opacity: pressed ? 0.6 : 1 })}>
                <ShareIcon size={16} color={HT.color.brand} />
                <T v="strong" style={{ color: HT.color.brand, fontSize: 13 }}>Invite</T>
              </Pressable>
            ) : null}
          </View>
        ))}
        {adding ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
            <TextInput keyboardAppearance={HT.scheme} value={newName} onChangeText={setNewName} placeholder="Their name" placeholderTextColor={HT.color.faint} autoFocus maxLength={40}
              accessibilityLabel="New person's name" onSubmitEditing={addPerson} returnKeyType="done" autoCapitalize="words"
              style={{ flex: 1, height: 48, paddingVertical: 0, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: HT.color.chipBorder,
                fontFamily: HT.font.semibold, fontSize: 15, color: HT.color.ink }} />
            <Button title="Add" onPress={addPerson} disabled={!newName.trim()} style={{ paddingHorizontal: 18 }} />
          </View>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, opacity: pressed ? 0.6 : 1 })}>
            <PlusIcon size={16} color={HT.color.brand} />
            <T v="strong" style={{ color: HT.color.brand }}>Add someone</T>
          </Pressable>
        )}
      </Card>
      <ErrorNote message={error} />
    </View>
  );

  const list = (
    <View style={{ gap: 8 }}>
      <T v="heading">What's been paid</T>
      <Card style={{ paddingVertical: 4 }}>
        {items === null ? <T v="muted" style={{ paddingVertical: 16, textAlign: 'center' }}>Loading…</T> : null}
        {items?.length === 0 ? <T v="muted" style={{ paddingVertical: 16, textAlign: 'center' }}>Nothing yet. Add the first thing someone paid for.</T> : null}
        {(items ?? []).map((e, i) => (
          <ExpenseRow key={e.id} e={e} members={group.members} last={i === (items?.length ?? 0) - 1} onPress={() => router.push(`/expense/${e.id}` as Href)} />
        ))}
      </Card>
    </View>
  );

  // Who paid for what: the map (or, one tap away, paid vs. fair share bars).
  const rows = group.who_paid ?? [];
  const mapPeople = group.members.map((m, i) => ({ id: m.id, name: m.first_name, index: i, photo: m.photo_url, you: m.id === me.id }));
  // A one-on-one tab already says it all in one line: the map is for groups.
  const showMap = rows.filter((r) => r.paid_cents > 0 || r.share_cents > 0).length >= 3 && group.total_spent_cents > 0;
  const toggle = (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, borderRadius: 999, backgroundColor: '#FFFFFF14' }}>
      {(['map', 'chart'] as const).map((k) => (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: view === k }} onPress={() => { setView(k); if (k === 'chart') markDemo('chart'); }}
          style={({ pressed }) => ({ minHeight: 34, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center',
            backgroundColor: view === k ? HT.color.glow : 'transparent', opacity: pressed ? 0.75 : 1 })}>
          <T style={{ fontFamily: HT.font.bold, fontSize: 13, color: view === k ? '#241A23' : HT.color.onDarkText }}>{k === 'map' ? 'Map' : 'Chart'}</T>
        </Pressable>
      ))}
    </View>
  );
  const whoPaid = showMap ? (
    <View style={{ gap: 8 }}>
      <T v="heading">Who paid for what</T>
      {view === 'map' ? (
        wide ? (
          <Card dark fireflies style={{ padding: 0, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 7, padding: 22, gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <T v="small" style={{ color: HT.color.darkCardMuted }}>Bigger circle, more paid · arrows are who pays whom</T>
                  {toggle}
                </View>
                <SettleMap rows={rows} plan={plan} people={mapPeople} height={rows.length > 3 ? 470 : 400} />
              </View>
              <View style={{ flex: 4, backgroundColor: HT.color.surface, padding: 22, gap: 14 }}>
                <T v="strong" style={{ fontSize: 13, letterSpacing: 0.6, color: HT.color.muted }}>IN PLAIN WORDS</T>
                <WhoPaidList rows={rows} people={mapPeople} />
                {plan.length ? (
                  <>
                    <T v="strong" style={{ fontSize: 13, letterSpacing: 0.6, color: HT.color.muted, marginTop: 6 }}>TO SQUARE UP</T>
                    {plan.map((t) => (
                      <T key={`${t.from_member_id}-${t.to_member_id}`} style={{ fontSize: 14, color: HT.color.ink }}>
                        <T v="strong" style={{ fontSize: 14 }}>{nameOf(t.from_member_id)}</T> {t.from_member_id === me.id ? 'pay' : 'pays'} <T v="strong" style={{ fontSize: 14 }}>{t.to_member_id === me.id ? 'you' : nameOf(t.to_member_id)}</T> <T style={{ fontFamily: HT.font.monoBold, fontSize: 14 }}>{formatCents(t.cents)}</T>
                      </T>
                    ))}
                  </>
                ) : <T v="muted">Everyone is square.</T>}
              </View>
            </View>
          </Card>
        ) : (
          <>
            <Card dark fireflies style={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 }}>
                <T v="small" style={{ color: HT.color.darkCardMuted, flex: 1 }}>Arrows are who pays whom</T>
                {toggle}
              </View>
              <SettleMap compact rows={rows} plan={plan} people={mapPeople} height={rows.length > 3 ? 420 : 300} />
            </Card>
            <Card style={{ paddingVertical: 4 }}><WhoPaidList rows={rows} people={mapPeople} /></Card>
          </>
        )
      ) : (
        <Card style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T v="strong">Paid vs. fair share</T>
            <View style={{ backgroundColor: HT.color.brand, borderRadius: 999 }}>{toggle}</View>
          </View>
          <PaidVsShare rows={rows} people={mapPeople} />
        </Card>
      )}
    </View>
  ) : null;

  // Settled: it can come off the Friends list (it comes back if anything new is added).
  const canRemove = net === 0 && !pending.some((p) => p.from_member_id === me.id || p.to_member_id === me.id) && (items?.length ?? 0) > 0;
  const removeLink = canRemove ? (
    <Button kind="link" title="Remove from my Friends list" onPress={async () => {
      try {
        await api(`/v1/households/${id}/hide`, { body: {} });
        await refresh();
        goBack('/groups' as Href);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Couldn't remove it.");
      }
    }} />
  ) : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: HT.color.ground }} edges={['top', 'left', 'right']}>
      {desktop ? topNav : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: HT.maxWidth.content, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: 8, gap: 18 }}>
          <PageHeader onBack={() => goBack('/groups' as Href)}
            title={group.members.filter((m) => !m.former).length === 2 ? group.members.find((m) => !m.you && !m.former)?.display_name ?? group.name : group.name} />
          {wide ? whoPaid : null}
          {wide ? (
            <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
              <View style={{ flex: 5, gap: 18 }}>{summary}{settle}{people}{removeLink}</View>
              <View style={{ flex: 6 }}>{list}</View>
            </View>
          ) : (
            <>{summary}{whoPaid}{settle}{list}{people}{removeLink}</>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
