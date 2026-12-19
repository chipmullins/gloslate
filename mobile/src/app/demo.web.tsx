import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { FullScreenLoader } from '@/components/bunny-loader';
import { Button, NightSurface, T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { startDemo } from '@/components/demo-entry';
import { useSession } from '@/lib/session';

/** app.gloslate.app/demo (the link for portfolios): makes a fresh demo household and signs you in. */
export default function Demo() {
  const { user, signIn } = useSession();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  // Already in a demo that's still going: just open it. Signed in for real: don't touch that account.
  const signedIn = !!user;

  async function go() {
    setError(null);
    try {
      await startDemo(signIn);
      router.replace('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't start the demo. Try again.");
    }
  }

  useEffect(() => {
    if (signedIn || started.current) return;
    started.current = true;
    go();
  }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  if (signedIn) return <Redirect href="/" />;
  if (!error) return <FullScreenLoader tone="night" />;
  return (
    <NightSurface fireflies style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ maxWidth: HT.maxWidth.form, width: '100%', gap: 14 }}>
        <T v="title" style={{ color: HT.color.onDarkText }} accessibilityRole="header">The demo didn't start</T>
        <T v="body" style={{ color: HT.color.darkCardMuted }}>{error}</T>
        <Button title="Try again" kind="onDark" onPress={go} />
        <Button title="Go to sign in" kind="glass" onPress={() => router.replace('/welcome')} />
      </View>
    </NightSurface>
  );
}
