import { router, usePathname, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CheckIcon, HouseMark } from '@/components/icons';
import { T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import type { User } from '@/lib/api';
import { markDemo, trackDemo, useDemoDone, type DemoStep } from '@/lib/demo-progress';

type Step = { key: DemoStep; label: string; how: string; href: string };

function steps(tour: NonNullable<User['demo_tour']>, alex: string, confirmed: boolean): Step[] {
  const all: (Step | null)[] = [
    tour.trip_id ? { key: 'chart', label: 'See who paid for what at the lake', how: 'Switch the map to Chart', href: `/group/${tour.trip_id}` } : null,
    // Once it's confirmed nothing is pending, but the step stays, ticked, so your progress never goes backwards.
    tour.pending_payment_id || confirmed ? { key: 'confirm', label: `Confirm ${alex}'s payment`, how: 'Tap "Yes, I got it"', href: tour.pending_payment_id ? `/payments/${tour.pending_payment_id}` : '/activity' } : null,
    { key: 'paid-for', label: 'Add something you paid for a friend', how: 'Pick "All for" someone', href: '/add' },
    tour.owe_tab_id
      ? { key: 'settle', label: `Pay ${tour.owe_name} back`, how: `Tap I paid, ${tour.owe_name} confirms`, href: `/group/settle?hid=${tour.owe_tab_id}&from=${tour.owe_member_id}&to=${tour.owe_to_id}` }
      : { key: 'settle', label: 'Settle up with someone', how: 'Open a person, tap I paid', href: '/groups' },
    tour.statement_id ? { key: 'statement', label: "Open last month's statement", how: 'Every line, netted', href: `/statements/${tour.statement_id}` } : null,
    { key: 'activity', label: 'See where the money went', how: 'Spending by category', href: '/activity' },
    { key: 'recap', label: 'Open your year on the slate', how: 'A shareable recap', href: '/recap' },
  ];
  return all.filter((st): st is Step => !!st);
}

const KEY = (id: string) => `gloslate.demoGuide.${id}`;
/** Starts open only where there's empty space beside the page; anywhere smaller it starts as the pill so it never covers the app. */
const loadOpen = (id: string, open: boolean): boolean => {
  try { const v = globalThis.localStorage?.getItem(KEY(id)); return v === null || v === undefined ? open : JSON.parse(v).open ?? open; } catch { return open; }
};
const saveOpen = (id: string, open: boolean) => { try { globalThis.localStorage?.setItem(KEY(id), JSON.stringify({ open })); } catch { /* memory only */ } };

function openHowItWorks() {
  markDemo('how');
  // The engineering page is on this same host; a new tab keeps your place in the demo.
  if (typeof window !== 'undefined') window.open('/under-the-hood', '_blank', 'noopener');
}

/**
 * The demo's corner guide (website only): things worth doing, each ticked off
 * only when you really do it (confirm the payment, switch to Chart, add
 * something for a friend...); tapping a row just takes you there. It ends with
 * how the app is built, and folds down to a pill that shows your progress.
 */
export function DemoGuide({ user, hidden }: { user: User; hidden?: boolean }) {
  const path = usePathname();
  const { width } = useLayout();
  const narrow = width < 760;
  const roomy = width >= 1800;
  trackDemo(user.id);
  const done = useDemoDone();
  const [open, setOpenState] = useState(() => loadOpen(user.id, roomy));
  const list = steps(user.demo_tour ?? {}, user.demo_tour?.roommate_name ?? 'Alex', done.has('confirm'));
  const setOpen = (v: boolean) => { setOpenState(v); saveOpen(user.id, v); };

  if (hidden || path === '/add' || path === '/itemize') return null;
  const n = list.filter((st) => done.has(st.key)).length;
  const all = n === list.length;
  const toggle = setOpen;
  const fixed = { position: 'fixed' as 'absolute', right: narrow ? 12 : 24, bottom: narrow ? 92 : 24, zIndex: 50 };

  if (!open) {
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
      style={{ ...fixed, width: narrow ? Math.min(310, width - 24) : 310, borderRadius: 22, overflow: 'hidden', backgroundColor: HT.color.surface,
        borderWidth: 1, borderColor: HT.color.hairline, shadowColor: '#140C18', shadowOpacity: 0.22, shadowRadius: 30, shadowOffset: { width: 0, height: 14 } }}>
      <View style={{ backgroundColor: '#2A1A33', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <HouseMark size={30} inverted />
        <View style={{ flex: 1 }}>
          <T style={{ fontFamily: HT.font.bold, fontSize: 15, color: HT.color.onDarkText }}>Try these</T>
          <T style={{ fontFamily: HT.font.medium, fontSize: 12.5, color: HT.color.darkCardMuted }}>{all ? "You've done it all. Nice." : `${n} of ${list.length} done`}</T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fold the guide away" onPress={() => toggle(false)} hitSlop={8}
          style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF14', opacity: pressed ? 0.7 : 1 })}>
          <T style={{ color: HT.color.onDarkText, fontSize: 18, lineHeight: 20 }}>–</T>
        </Pressable>
      </View>
      <View style={{ height: 4, backgroundColor: HT.color.hairline }}>
        <View style={{ height: 4, width: `${(n / list.length) * 100}%`, backgroundColor: HT.color.glow }} />
      </View>
      <T v="small" style={{ paddingHorizontal: 14, paddingTop: 8, fontSize: 12 }}>Each one ticks off when you actually do it.</T>
      <View style={{ paddingVertical: 4 }}>
        {list.map((st) => {
          const did = done.has(st.key);
          return (
            <Pressable key={st.key} accessibilityRole="link" accessibilityState={{ checked: did }} onPress={() => { if (!roomy) toggle(false); router.push(st.href as Href); }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 6, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
                backgroundColor: did ? HT.color.owedToYou : 'transparent', borderWidth: did ? 0 : 1.5, borderColor: HT.color.chipBorder }}>
                {did ? <CheckIcon size={13} color="#FFFFFF" /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <T style={{ fontSize: 14, color: did ? HT.color.muted : HT.color.ink, textDecorationLine: did ? 'line-through' : 'none' }}>{st.label}</T>
                {did ? null : <T v="small" style={{ fontSize: 12 }}>{st.how}</T>}
              </View>
              <T style={{ color: HT.color.faint, fontSize: 16 }}>›</T>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="link" accessibilityLabel="How it's built: the architecture, opens in a new tab" onPress={openHowItWorks}
        style={({ pressed }) => ({ margin: 10, marginTop: 2, padding: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 10,
          backgroundColor: all ? '#2A1A33' : HT.color.brandTint, opacity: pressed ? 0.8 : 1 })}>
        <View style={{ flex: 1 }}>
          <T style={{ fontFamily: HT.font.bold, fontSize: 14, color: all ? HT.color.glow : HT.color.brand }}>{all ? 'Now see how it\'s built' : 'How it\'s built'}</T>
          <T style={{ fontSize: 12, color: all ? HT.color.darkCardMuted : HT.color.muted }}>Rails API, Expo app, the ledger rules</T>
        </View>
        <T style={{ color: all ? HT.color.glow : HT.color.brand, fontSize: 16 }}>↗</T>
      </Pressable>
    </View>
  );
}
