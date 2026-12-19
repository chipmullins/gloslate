import { Redirect } from 'expo-router';

/** The demo is website-only (demo.web.tsx); in the phone apps this address just opens the app. */
export default function Demo() {
  return <Redirect href="/" />;
}
