import { Platform } from 'react-native';

import { api, ApiError, type SignInResult } from '@/lib/api';

/** "Try the demo": the server makes a fresh demo household just for this visitor and signs them in. */
export async function startDemo(signIn: (token: string) => Promise<void>) {
  const res = await api<SignInResult>('/v1/demo', {
    token: null,
    body: { platform: Platform.OS, device_name: Platform.OS === 'web' ? 'Browser' : 'Demo' },
  });
  if (res.status !== 'signed_in') throw new ApiError(500, "Couldn't start the demo. Try again.");
  await signIn(res.token);
}
