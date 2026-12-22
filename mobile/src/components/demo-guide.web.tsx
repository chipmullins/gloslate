import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { CheckIcon, HouseMark } from '@/components/icons';
import { T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import type { User } from '@/lib/api';

type Step = { key: string; label: string; href: string; match: (path: string) => boolean };

function steps(tour: NonNullable<User['demo_tour']>, alex: string): Step[] {
  const all: (Step | null)[] = [
    tour.pending_payment_id ? { key: 'confirm', label: `Confirm ${alex}'s payment`, href: `/payments/${tour.pending_payment_id}`, match: (p) => p.startsWith('/payments/') } : null,
    tour.trip_id ? { key: 'map', label: 'See who paid for what on the lake trip', href: `/group/${tour.trip_id}`, match: (p) => p === `/group/${tour.trip_id}` } : null,
    tour.statement_id ? { key: 'statement', label: "Read last month's statement", href: `/statements/${tour.statement_id}`, match: (p) => p.startsWith('/statements/') } : null,
    { key: 'add', label: 'Add something you paid for a friend', href: '/add', match: (p) => p === '/add' },
    { key: 'activity', label: 'See where the money went', href: '/activity', match: (p) => p === '/activity' },
    { key: 'bills', label: 'Check the bills coming up', href: '/bills', match: (p) => p === '/bills' },
    { key: 'recap', label: 'Open your year on the slate', href: '/recap', match: (p) => p === '/recap' },
  ];
  return all.filter((s): s is Step => !!s);
}

const KEY = (id: string) => `gloslate.demoGuide.${id}`;
type Saved = { done: string[]; open: boolean };
/** Open on a computer; on a phone it starts as the pill so it doesn't cover the screen. */
const load = (id: string, open: boolean): Saved => {
  try { return { done: [], open, ...JSON.parse(globalThis.localStorage?.getItem(KEY(id)) ?? '{}') }; } catch { return { done: [], open }; }
};
const save = (id: string, s: Saved) => { try { globalThis.localStorage?.setItem(KEY(id), JSON.stringify(s)); } catch { /* memory only */ } };

/**
 * The demo's corner guide (website only): a short list of things worth trying,
 * ticked off as you visit them, folding down to a pill that shows your progress.
 */
export function DemoGuide({ user, hidden }: { user: User; hidden?: boolean }) {
  const path = usePathname();
  const { width } = useLayout();
  const narrow = width < 760;
  const [s, setS] = useState<Saved>(() => load(user.id, !narrow));
  const list = steps(user.demo_tour ?? {}, user.demo_tour?.roommate_name ?? 'Alex');

  // Visiting a step's page ticks it (recorded while rendering, React's way to follow the route).
  const hit = list.find((st) => st.match(path) && !s.done.includes(st.key));
  if (hit) setS({ ...s, done: [...s.done, hit.key] });
  useEffect(() => save(user.id, s), [user.id, s]);

  if (hidden || path === '/add' || path === '/itemize') return null;
  const n = list.filter((st) => s.done.includes(st.key)).length;
  const toggle = (open: boolean) => { const next = { ...s, open }; setS(next); save(user.id, next); };
  const fixed = { position: 'fixed' as 'absolute', right: narrow ? 12 : 24, bottom: narrow ? 92 : 24, zIndex: 50 };

  if (!s.open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`Demo guide, ${n} of ${list.length} tried. Open.`} onPress={() => toggle(true)}
        style={{ ...fixed, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 14, height: 44, borderRadius: 22,
          backgroundColor: '#2A1A33', borderWidth: 1, borderColor: `${HT.color.glow}66`,
          shadowColor: '#140C18', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}>
        <HouseMark size={28} inverted />
        <T style={{ fontFamily: HT.font.bold, fontSize: 14, color: HT.color.onDarkText }}>Try these</T>
        <T style={{ fontFamily: HT.font.monoBold, fontSize: 13, color: HT.color.glow }}>{n}/{list.length}</T>
      </Pressable>
    );
  }

  return (
    <View accessibilityRole="summary" accessibilityLabel="Demo guide"
      style={{ ...fixed, width: narrow ? Math.min(330, width - 24) : 330, borderRadius: 22, overflow: 'hidden', backgroundColor: HT.color.surface,
        borderWidth: 1, borderColor: HT.color.hairline, shadowColor: '#140C18', shadowOpacity: 0.22, shadowRadius: 30, shadowOffset: { width: 0, height: 14 } }}>
      <View style={{ backgroundColor: '#2A1A33', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <HouseMark size={30} inverted />
        <View style={{ flex: 1 }}>
          <T style={{ fontFamily: HT.font.bold, fontSize: 15, color: HT.color.onDarkText }}>Try these</T>
          <T style={{ fontFamily: HT.font.medium, fontSize: 12.5, color: HT.color.darkCardMuted }}>{n === list.length ? "You've seen it all. Nice." : `${n} of ${list.length} tried`}</T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fold the guide away" onPress={() => toggle(false)} hitSlop={8}
          style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF14', opacity: pressed ? 0.7 : 1 })}>
          <T style={{ color: HT.color.onDarkText, fontSize: 18, lineHeight: 20 }}>–</T>
        </Pressable>
      </View>
      <View style={{ height: 4, backgroundColor: HT.color.hairline }}>
        <View style={{ height: 4, width: `${(n / list.length) * 100}%`, backgroundColor: HT.color.glow }} />
      </View>
      <View style={{ paddingVertical: 6 }}>
        {list.map((st) => {
          const done = s.done.includes(st.key);
          return (
            <Pressable key={st.key} accessibilityRole="link" accessibilityState={{ checked: done }} onPress={() => router.push(st.href as Href)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 9, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
                backgroundColor: done ? HT.color.owedToYou : 'transparent', borderWidth: done ? 0 : 1.5, borderColor: HT.color.chipBorder }}>
                {done ? <CheckIcon size={13} color="#FFFFFF" /> : null}
              </View>
              <T style={{ flex: 1, fontSize: 14, color: done ? HT.color.muted : HT.color.ink, textDecorationLine: done ? 'line-through' : 'none' }}>{st.label}</T>
              <T style={{ color: HT.color.faint, fontSize: 16 }}>›</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
