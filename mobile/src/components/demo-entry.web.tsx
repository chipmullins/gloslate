import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { api, ApiError, signOutReason, type SignInResult } from '@/lib/api';
import { useSession } from '@/lib/session';

/** "Try the demo": the server makes a fresh demo household just for this visitor and signs them in. */
export async function startDemo(signIn: (token: string) => Promise<void>) {
  const res = await api<SignInResult>('/v1/demo', { token: null, body: { platform: 'web', device_name: 'Browser' } });
  if (res.status !== 'signed_in') throw new ApiError(500, "Couldn't start the demo. Try again.");
  await signIn(res.token);
}

/** The demo button under the sign-in form (website only). */
export function DemoEntry({ onError }: { onError: (message: string | null) => void }) {
  const { signIn } = useSession();
  const [busy, setBusy] = useState(false);
  // A demo that just hit its 24 hours lands here; say so once.
  const [ended] = useState(() => { const v = signOutReason.code === 'demo_expired'; signOutReason.code = null; return v; });

  async function go() {
    onError(null);
    setBusy(true);
    try {
      await startDemo(signIn);
      router.replace('/');
    } catch (e) {
      onError(e instanceof ApiError ? e.message : "Couldn't start the demo. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 10, paddingTop: 4 }}>
      <View style={{ height: 1, backgroundColor: HT.color.hairline }} />
      {ended ? <T v="small" style={{ textAlign: 'center' }}>Your demo ended. Start a fresh one any time.</T> : null}
      <Button title="Try the demo" kind="secondary" onPress={go} loading={busy} accessibilityLabel="Try the demo, no sign-up" />
      <T v="small" style={{ textAlign: 'center' }}>No sign-up. A made-up home with a few months of history, just for you.</T>
    </View>
  );
}
