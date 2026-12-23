import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DemoGuide } from '@/components/demo-guide';
import { HouseMark } from '@/components/icons';
import { Button, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useSession } from '@/lib/session';

// Whether this visitor has seen the welcome, per demo, in this browser (if
// storage is blocked it just shows again next time).
const seenKey = (id: string) => `gloslate.demoWelcome.${id}`;
const wasSeen = (id: string) => { try { return globalThis.localStorage?.getItem(seenKey(id)) === '1'; } catch { return false; } };
const markSeen = (id: string) => { try { globalThis.localStorage?.setItem(seenKey(id), '1'); } catch { /* memory only */ } };

/** A one-line banner while you're in "Try the demo", and a short welcome the first time. */
export function DemoBanner() {
  const { user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const narrow = useLayout().width < 560;
  const id = user?.id ?? '';
  const [open, setOpen] = useState(() => !!id && !wasSeen(id));
  if (!user?.demo) return null;

  const alex = user.demo_tour?.roommate_name ?? 'Alex';
  function close() {
    markSeen(id);
    setOpen(false);
  }
  async function signUp() {
    close();
    await signOut();
    router.replace('/welcome');
  }

  const link = (label: string, onPress: () => void, hint?: string) => (
    <Pressable accessibilityRole="link" accessibilityHint={hint} onPress={onPress} style={{ minHeight: HT.minTouch, justifyContent: 'center', flexShrink: 0 }}>
      <T v="strong" style={{ color: HT.color.brand, fontSize: 13.5, textDecorationLine: 'underline' }}>{label}</T>
    </Pressable>
  );

  return (
    <>
    <View style={{ backgroundColor: HT.color.brandTint, borderBottomWidth: 1, borderBottomColor: HT.color.hairline, paddingTop: insets.top, paddingHorizontal: 16 }}>
      <View accessibilityRole="summary" style={{ width: '100%', maxWidth: HT.maxWidth.content, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap',
        alignItems: 'center', justifyContent: 'center', columnGap: 14 }}>
        <T v="small" style={{ color: HT.color.ink, flexShrink: 1, paddingVertical: 6 }}>
          {narrow ? "You're in a demo." : "You're in a demo. Nothing here is real, and it resets in 24 hours."}
        </T>
        {link('Tips', () => setOpen(true))}
        {narrow ? null : link("How it's built", () => window.open('/under-the-hood', '_blank', 'noopener'), 'Opens in a new tab')}
        {link('Sign up for real', signUp, 'Leaves the demo and opens sign in')}
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable accessibilityLabel="Close" onPress={close}
          style={{ flex: 1, backgroundColor: 'rgba(20, 12, 24, 0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          {/* Taps inside the card don't close it. */}
          <Pressable accessibilityRole="none" onPress={() => {}} style={{ width: '100%', maxWidth: 420, backgroundColor: HT.color.surface, borderRadius: HT.radius.card,
            padding: 24, gap: 14, alignItems: 'center' }}>
            <HouseMark size={64} />
            <T v="title" accessibilityRole="header" style={{ textAlign: 'center' }}>Welcome to the demo</T>
            <T v="muted" style={{ textAlign: 'center' }}>
              You're Sam. You share a place with {alex}, just got back from a lake weekend with four friends, and keep tabs with a few more. It's all made up, it's only yours, and it resets in 24 hours.
            </T>
            <View style={{ alignSelf: 'stretch', gap: 8, paddingVertical: 2 }}>
              {[`Confirm ${alex}'s payment to wipe the slate clean`, 'Open Lake weekend in Friends to see who paid for what', 'Add "Costco run" and your usual split comes back', 'Open Activity to see where the money went'].map((t, i) => (
                <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: HT.color.brandTint }}>
                    <T style={{ fontFamily: HT.font.bold, fontSize: 12.5, lineHeight: 16, color: HT.color.brand }}>{i + 1}</T>
                  </View>
                  <T v="body" style={{ flex: 1, fontSize: 14.5 }}>{t}</T>
                </View>
              ))}
            </View>
            <T v="small" style={{ textAlign: 'center' }}>There's more under "Try these" in the corner.</T>
            <Button title="Start exploring" onPress={close} style={{ alignSelf: 'stretch' }} />
            {link('How it works under the hood', () => { close(); globalThis.open?.('/under-the-hood', '_blank', 'noopener'); })}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
      <DemoGuide user={user} hidden={open} />
    </>
  );
}
