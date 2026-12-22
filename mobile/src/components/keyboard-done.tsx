import { InputAccessoryView, Keyboard, Platform, Pressable, View } from 'react-native';

import { T } from '@/components/ui';
import { HT } from '@/constants/theme';

/** Give number inputs inputAccessoryViewID={DONE_BAR} so the iPhone number pad (no Return key) can close. */
export const DONE_BAR = 'gloslate-done-bar';

/** A Done bar above the iPhone keyboard. Android's number pad has its own check key; the web has no on-screen keyboard bar. */
export function KeyboardDone() {
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={DONE_BAR}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12, paddingVertical: 6,
        backgroundColor: HT.color.surface, borderTopWidth: 1, borderTopColor: HT.color.hairline }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Done, close the keyboard" onPress={() => Keyboard.dismiss()}
          hitSlop={8} style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
          <T v="strong" style={{ color: HT.color.brand, fontSize: 16 }}>Done</T>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}
