import { router, type Href, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExpenseRow } from '@/components/expense-row';
import { mergeLedger, PaymentRow } from '@/components/payment-row';
import { ChevronIcon, SearchIcon } from '@/components/icons';
import { Button, Card, Money, T } from '@/components/ui';
import { WebTopNav } from '@/components/web-top-nav';
import { SpendingChart, type Insights } from '@/components/spending-chart';
import { formatCents } from '@/lib/money';
import { useTabBarInset } from '@/components/pill-tab-bar';
import { HT } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { api, CATEGORIES, type Expense, type Household, type PaymentLogRow, type StatementSummary } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useWarmFocus } from '@/hooks/use-warm-focus';
import { markDemo } from '@/lib/demo-progress';

/** History (searchable by item, person, category) and monthly statements. */
export default function Activity() {
  useFocusEffect(useCallback(() => markDemo('activity'), []));
  const { households } = useSession();
  const { wide, gutter, desktop } = useLayout();
  const tabInset = useTabBarInset();
  const id = households.find((h) => h.kind !== 'group')?.id;
  const [home, setHome] = useState<Household | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [totals, setTotals] = useState<{ count: number; total_cents: number; my_share_cents: number } | null>(null);
  const [items, setItems] = useState<Expense[]>([]);
  // Payments sit in the list with expenses; the switch shows one kind or both.
  const [show, setShow] = useState<'all' | 'expenses' | 'payments'>('all');
  const [pays, setPays] = useState<PaymentLogRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [statements, setStatements] = useState<StatementSummary[]>([]);
  const [insights, setInsights] = useState<Insights | null>(null);
  // Home: this home's history and statements. Everyone: the home plus every group.
  const [scope, setScope] = useState<'home' | 'all'>(id ? 'home' : 'all');
  const [all, setAll] = useState<{ e: Expense; place: Household }[] | null>(null);
  const hasGroups = households.some((h) => h.kind === 'group');

  const searchAll = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    const places = await Promise.all(households.map((h) => api<{ data: Household }>(`/v1/households/${h.id}`).then((r) => r.data).catch(() => null)));
    const lists = await Promise.all(places.map((place) => (place
      ? api<{ data: Expense[] }>(`/v1/households/${place.id}/history?${params}`).then((r) => r.data.map((e) => ({ e, place }))).catch(() => [])
      : Promise.resolve([]))));
    setAll(lists.flat().sort((a, b) => (a.e.created_at < b.e.created_at ? 1 : -1)).slice(0, 80));
  }, [households, q, category]);

  const search = useCallback(async (before?: string) => {
    if (!id) return;
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    if (person) params.set('member_id', person);
    if (year) params.set('year', String(year));
    if (before) params.set('before', before);
    const r = await api<{ data: Expense[]; meta: { next_before: string | null; totals?: { count: number; total_cents: number; my_share_cents: number } } }>(`/v1/households/${id}/history?${params}`);
    setItems((cur) => (before ? [...cur, ...r.data] : r.data));
    setNext(r.meta.next_before);
    if (!before) {
      setTotals(r.meta.totals ?? null);
      const pp = new URLSearchParams();
      if (person) pp.set('member_id', person);
      if (year) pp.set('year', String(year));
      api<{ data: PaymentLogRow[] }>(`/v1/households/${id}/payment_log?${pp}`).then((x) => setPays(x.data)).catch(() => setPays([]));
    }
  }, [id, q, category, person, year]);

  useWarmFocus(useCallback(() => {
    if (!id) return;
    api<{ data: Household }>(`/v1/households/${id}`).then((r) => setHome(r.data)).catch(() => {});
    api<{ data: StatementSummary[] }>(`/v1/households/${id}/statements`).then((r) => setStatements(r.data)).catch(() => {});
    api<{ data: Insights }>(`/v1/households/${id}/insights`).then((r) => setInsights(r.data)).catch(() => setInsights(null));
  }, [id]));
  useEffect(() => {
    const t = setTimeout(() => { (scope === 'all' ? searchAll() : search()).catch(() => {}); }, 250);
    return () => clearTimeout(t);
  }, [scope, search, searchAll]);

  const thisYear = new Date().getFullYear();
  const totalsLabel = [
    q.trim() ? `"${q.trim()}"` : CATEGORIES.find((c) => c.key === category)?.label ?? (person ? null : 'Everything'),
    person ? `with ${home?.members.find((m) => m.id === person)?.first_name ?? 'them'}` : null,
    year ? `in ${year}` : null,
  ].filter(Boolean).join(' ');
  const chip = (on: boolean) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center' as const, borderWidth: on ? 1.5 : 1,
    borderColor: on ? HT.color.brand : HT.color.chipBorder, backgroundColor: on ? HT.color.brandTint : HT.color.surface });

  const statementList = (
    <View style={{ gap: 8 }}>
      <T v="heading">Statements</T>
      <Card style={{ paddingVertical: 4 }}>
        {statements.length === 0 ? <T v="muted" style={{ paddingVertical: 16, textAlign: 'center' }}>Your first statement arrives on the 1st. It's a record, not a deadline.</T> : null}
        {statements.map((s, i) => (
          <Pressable key={s.id} accessibilityRole="button" onPress={() => router.push(`/statements/${s.id}` as Href)}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: 12, borderBottomWidth: i < statements.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline }}>
            <View style={{ flex: 1 }}>
              <T v="strong">{s.title}</T>
              <T v="small">{s.summary}</T>
            </View>
            <ChevronIcon size={18} color={HT.color.muted} />
          </Pressable>
        ))}
      </Card>
    </View>
  );

  // Payments have no name or category to search, so a search or category shows expenses only.
  const paysShown = q.trim() || category ? [] : pays;
  const oldestLoaded = items.length ? items[items.length - 1].spent_on : null;
  const ledger = mergeLedger(show === 'payments' ? [] : items, show === 'expenses' ? [] : paysShown, show === 'payments' || !next ? null : oldestLoaded);
  const sent = paysShown.filter((p) => p.you_sent && p.status !== 'disputed').reduce((a, p) => a + p.amount_cents, 0);
  const got = paysShown.filter((p) => p.you_received && p.status !== 'disputed').reduce((a, p) => a + p.amount_cents, 0);
  const kindChip = (key: typeof show, label: string) => {
    const on = show === key;
    return (
      <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setShow(key)}
        style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', borderWidth: 1,
          borderColor: on ? HT.color.ink : HT.color.chipBorder, backgroundColor: on ? HT.color.ink : HT.color.surface }}>
        <T style={{ fontFamily: on ? HT.font.bold : HT.font.semibold, fontSize: 14, color: on ? HT.color.ground : HT.color.ink }}>{label}</T>
      </Pressable>
    );
  };

  const history = (
    <View style={{ gap: 10 }}>
      {scope === 'home' ? (
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
          {kindChip('all', 'All')}{kindChip('expenses', 'Expenses')}{kindChip('payments', 'Payments')}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: HT.color.surface, borderRadius: HT.radius.tile, borderWidth: 1, borderColor: HT.color.chipBorder, paddingHorizontal: 14 }}>
        <SearchIcon size={18} color={HT.color.muted} />
        <TextInput keyboardAppearance={HT.scheme} value={q} onChangeText={setQ} placeholder="Search items" placeholderTextColor={HT.color.faint} accessibilityLabel="Search items" returnKeyType="search"
          style={{ flex: 1, height: 48, paddingVertical: 0, fontFamily: HT.font.semibold, fontSize: 15.5, color: HT.color.ink }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {scope === 'home' ? [thisYear, thisYear - 1].map((y) => (
          <Pressable key={y} accessibilityRole="button" accessibilityState={{ selected: year === y }} onPress={() => setYear(year === y ? null : y)} style={chip(year === y)}>
            <T v="strong" style={{ fontSize: 13, color: year === y ? HT.color.brand : HT.color.ink }}>{y}</T>
          </Pressable>
        )) : null}
        {scope === 'home' ? <View style={{ width: 1, backgroundColor: HT.color.hairline, marginHorizontal: 4 }} /> : null}
        {(scope === 'home' ? home?.members ?? [] : []).filter((m) => !m.former).map((m) => (
          <Pressable key={m.id} accessibilityRole="button" accessibilityState={{ selected: person === m.id }} onPress={() => setPerson(person === m.id ? null : m.id)} style={chip(person === m.id)}>
            <T v="strong" style={{ fontSize: 13, color: person === m.id ? HT.color.brand : HT.color.ink }}>{m.you ? 'You' : m.first_name}</T>
          </Pressable>
        ))}
        <View style={{ width: 1, backgroundColor: HT.color.hairline, marginHorizontal: 4 }} />
        {CATEGORIES.map((c) => (
          <Pressable key={c.key} accessibilityRole="button" accessibilityState={{ selected: category === c.key }} onPress={() => setCategory(category === c.key ? null : c.key)} style={chip(category === c.key)}>
            <T v="strong" style={{ fontSize: 13, color: category === c.key ? HT.color.brand : HT.color.ink }}>{c.label}</T>
          </Pressable>
        ))}
      </ScrollView>
      {scope === 'home' && show === 'payments' && paysShown.length > 0 ? (
        <Card dark fireflies style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 18 }}>
          <View style={{ gap: 2 }}>
            <T style={{ fontFamily: HT.font.label, fontSize: 11, letterSpacing: 1.8, color: HT.color.glow }}>YOU SENT</T>
            <Money cents={sent} size={26} color={HT.color.onDarkText} />
          </View>
          <View style={{ gap: 2, alignItems: 'flex-end' }}>
            <T style={{ fontFamily: HT.font.label, fontSize: 11, letterSpacing: 1.8, color: HT.color.glow }}>YOU GOT</T>
            <Money cents={got} size={26} color={HT.color.onDarkOwed} />
          </View>
        </Card>
      ) : null}
      {scope === 'home' && show !== 'payments' && totals && totals.count > 0 && (q.trim() || category || person || year) ? (
        <Card dark style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingVertical: 18 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="small" style={{ color: HT.color.darkCardMuted, fontFamily: HT.font.bold }}>{totalsLabel}</T>
            <Money cents={totals.total_cents} size={30} color={HT.color.onDarkText} />
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T v="small" style={{ color: HT.color.darkCardMuted }}>{totals.count === 1 ? '1 expense' : `${totals.count} expenses`}</T>
            <T v="small" style={{ color: HT.color.darkCardMuted }}>Your share {formatCents(totals.my_share_cents)}</T>
          </View>
        </Card>
      ) : null}
      {scope === 'all' ? (
        <Card style={{ paddingVertical: 4 }}>
          {all?.length === 0 ? <T v="muted" style={{ paddingVertical: 16, textAlign: 'center' }}>{q || category ? 'Nothing matches' : 'Nothing logged yet'}</T> : null}
          {(all ?? []).map(({ e, place }, i) => (
            <View key={e.id}>
              <T v="small" style={{ paddingTop: 10, color: HT.color.brand }}>{place.name}</T>
              <ExpenseRow e={e} members={place.members} last={i === (all?.length ?? 0) - 1} onPress={() => router.push(`/expense/${e.id}` as Href)} />
            </View>
          ))}
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {ledger.length === 0 ? (
            <T v="muted" style={{ paddingVertical: 16, textAlign: 'center' }}>
              {show === 'payments' ? (q || category ? 'Payments have no names or categories to search' : 'No payments yet') : q || category || person ? 'Nothing matches' : 'Nothing logged yet'}
            </T>
          ) : null}
          {ledger.map((it, i) => it.kind === 'expense'
            ? <ExpenseRow key={it.e.id} e={it.e} members={home?.members ?? []} last={i === ledger.length - 1} onPress={() => router.push(`/expense/${it.e.id}` as Href)} />
            : <PaymentRow key={it.p.id} p={it.p} members={home?.members ?? []} last={i === ledger.length - 1} onPress={() => router.push(`/payments/${it.p.id}` as Href)} />)}
        </Card>
      )}
      {scope === 'home' && next && show !== 'payments' ? <Button title="Show older" kind="secondary" onPress={() => search(next)} /> : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: HT.color.ground }} edges={['top', 'left', 'right']}>
      {desktop ? <WebTopNav /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: tabInset }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: HT.maxWidth.content, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: 16, gap: 18 }}>
          <T v="hero" accessibilityRole="header">Activity</T>
          {id && hasGroups ? (
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: HT.color.segment, borderRadius: HT.radius.tile, padding: 4, gap: 4, width: '100%', maxWidth: 360, alignSelf: 'center' }}>
              {(['home', 'all'] as const).map((k) => (
                <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: scope === k }} onPress={() => setScope(k)}
                  style={{ flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: scope === k ? HT.color.surface : 'transparent' }}>
                  <T v="strong" style={{ fontSize: 14, color: scope === k ? HT.color.ink : HT.color.muted }}>{k === 'home' ? 'Home' : 'Everyone'}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {scope === 'all' ? history : wide ? (
            <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
              <View style={{ flex: 6 }}>{history}</View>
              <View style={{ flex: 4, gap: 24 }}>{insights ? <SpendingChart data={insights} /> : null}{statementList}</View>
            </View>
          ) : (
            <>{insights ? <SpendingChart data={insights} /> : null}{statementList}{history}</>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
