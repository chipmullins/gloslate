import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckIcon, ChevronIcon } from '@/components/icons';
import { T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useSession } from '@/lib/session';

type Step = { key: string; title: string; why: string; go: () => void };

// What's been tried, per demo, in this browser (a light convenience: if storage
// is blocked it just starts fresh).
const store = {
  read(id: string): { done: string[]; seen: boolean } {
    try { return JSON.parse(globalThis.localStorage?.getItem(`gloslate.demoTour.${id}`) ?? '') ?? { done: [], seen: false }; } catch { return { done: [], seen: false }; }
  },
  write(id: string, v: { done: string[]; seen: boolean }) {
    try { globalThis.localStorage?.setItem(`gloslate.demoTour.${id}`, JSON.stringify(v)); } catch { /* memory only */ }
  },
};

const openPage = (path: string) => {
  if (Platform.OS === 'web') globalThis.open?.(path, '_blank', 'noopener');
  else Linking.openURL(`https://gloslate.app${path}`).catch(() => {});
};

/** Shown on every screen while you're in "Try the demo", with a short guide to the best parts. */
export function DemoBanner() {
  const { user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const narrow = useLayout().width < 560; // phones: the message gets its own line, the buttons go under it
  const id = user?.id ?? '';
  const [state, setState] = useState(() => (id ? store.read(id) : { done: [], seen: false }));
  const [open, setOpen] = useState(() => !state.seen); // opens by itself the first time
  if (!user?.demo) return null;

  const t = user.demo_tour ?? {};
  const alex = t.roommate_name ?? 'Alex';
  const steps: Step[] = [
    { key: 'confirm', title: `Confirm ${alex}'s payment`, why: 'Watch the slate wipe clean when you\'re square.', go: () => router.navigate('/home' as Href) },
    { key: 'request', title: 'Open the request Jordan got', why: 'The public page behind every request link.', go: () => t.request_url && openPage(t.request_url) },
    { key: 'add', title: 'Add "Costco run"', why: 'Gloslate offers the split you used last time.', go: () => router.push('/add' as Href) },
    { key: 'activity', title: 'See where the money went', why: 'Spending by month, and what changed.', go: () => router.navigate('/activity' as Href) },
    { key: 'statement', title: 'Read last month\'s statement', why: 'Frozen once written, like a bank statement.', go: () => t.statement_id && router.push(`/statements/${t.statement_id}` as Href) },
    { key: 'hood', title: 'How it works under the hood', why: 'Integer cents and an append-only ledger.', go: () => openPage('/under-the-hood') },
  ];
  const done = new Set(state.done);

  function save(next: { done: string[]; seen: boolean }) {
    setState(next);
    store.write(id, next);
  }
  function toggle() {
    setOpen((o) => !o);
    if (!state.seen) save({ ...state, seen: true });
  }
  function run(s: Step) {
    save({ seen: true, done: done.has(s.key) ? state.done : [...state.done, s.key] });
    setOpen(false);
    s.go();
  }
  async function signUp() {
    await signOut();
    router.replace('/welcome');
  }

  return (
    <View style={{ backgroundColor: HT.color.brandTint, borderBottomWidth: 1, borderBottomColor: HT.color.hairline, paddingTop: insets.top, paddingHorizontal: 16 }}>
      {/* One row on a computer; on a phone the message takes the first line and the buttons share the second. */}
      <View accessibilityRole="summary" style={{ width: '100%', maxWidth: HT.maxWidth.content, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap',
        alignItems: 'center', justifyContent: narrow ? 'space-between' : 'center', columnGap: 12 }}>
        <T v="small" style={{ color: HT.color.ink, flexShrink: 1, paddingTop: 6, paddingBottom: narrow ? 0 : 6, width: narrow ? '100%' : undefined }}>
          You're in a demo. Nothing here is real, and it resets in 24 hours.
        </T>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`What to try, ${done.size} of ${steps.length} done`}
          onPress={toggle} style={{ minHeight: HT.minTouch, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <T v="strong" style={{ color: HT.color.brand, fontSize: 13.5 }}>What to try</T>
          <View style={{ minWidth: 34, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: HT.color.surface, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontFamily: HT.font.bold, fontSize: 11, color: HT.color.brand }}>{done.size}/{steps.length}</T>
          </View>
        </Pressable>
        <Pressable accessibilityRole="link" accessibilityHint="Leaves the demo and opens sign in" onPress={signUp}
          style={{ minHeight: HT.minTouch, justifyContent: 'center', flexShrink: 0 }}>
          <T v="strong" style={{ color: HT.color.brand, fontSize: 13.5, textDecorationLine: 'underline' }}>Sign up for real</T>
        </Pressable>
      </View>

      {open ? (
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingBottom: 12, gap: 8 }}>
          <T v="small" style={{ color: HT.color.muted }}>A one-minute tour. This is a real copy of Gloslate, just for you: tap anything.</T>
          <View style={{ backgroundColor: HT.color.surface, borderRadius: HT.radius.card, paddingVertical: 4, paddingHorizontal: 14 }}>
            {steps.map((s, i) => {
              const ok = done.has(s.key);
              return (
                <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={`${s.title}. ${s.why}${ok ? ' Done.' : ''}`} onPress={() => run(s)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, opacity: pressed ? 0.7 : 1,
                    borderBottomWidth: i < steps.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline })}>
                  <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: ok ? HT.color.owedToYou : 'transparent', borderWidth: ok ? 0 : 1.5, borderColor: HT.color.chipBorder }}>
                    {ok ? <CheckIcon size={14} color="#FFFFFF" /> : <T style={{ fontFamily: HT.font.bold, fontSize: 11, color: HT.color.muted }}>{i + 1}</T>}
                  </View>
                  <View style={{ flex: 1, paddingVertical: 8 }}>
                    <T v="strong" style={{ fontSize: 14.5, color: ok ? HT.color.muted : HT.color.ink }}>{s.title}</T>
                    <T v="small">{s.why}</T>
                  </View>
                  <ChevronIcon size={16} color={HT.color.muted} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}
