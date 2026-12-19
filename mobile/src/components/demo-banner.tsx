import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { useSession } from '@/lib/session';

/** Shown on every screen while you're in "Try the demo". */
export function DemoBanner() {
  const { user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  if (!user?.demo) return null;

  async function signUp() {
    await signOut();
    router.replace('/welcome');
  }

  return (
    <View accessibilityRole="summary"
      style={{ backgroundColor: HT.color.brandTint, borderBottomWidth: 1, borderBottomColor: HT.color.hairline,
        paddingTop: insets.top, paddingHorizontal: 16 }}>
      {/* One row on every width: the message wraps beside the link on a phone. */}
      <View style={{ width: '100%', maxWidth: HT.maxWidth.content, alignSelf: 'center', flexDirection: 'row',
        alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <T v="small" style={{ color: HT.color.ink, flexShrink: 1, paddingVertical: 6 }}>
          You're in a demo. Nothing here is real, and it resets in 24 hours.
        </T>
        <Pressable accessibilityRole="link" accessibilityHint="Leaves the demo and opens sign in" onPress={signUp}
          style={{ minHeight: HT.minTouch, justifyContent: 'center', flexShrink: 0 }}>
          <T v="strong" style={{ color: HT.color.brand, fontSize: 13.5, textDecorationLine: 'underline' }}>Sign up for real</T>
        </Pressable>
      </View>
    </View>
  );
}
