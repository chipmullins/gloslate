/**
 * "Try the demo" lives on the website only (demo-entry.web.tsx). The phone apps
 * get these empty stand-ins, so no demo code ships in them.
 */
export function DemoEntry(_: { onError: (message: string | null) => void }) {
  return null;
}

export async function startDemo(_signIn: (token: string) => Promise<void>): Promise<void> {
  throw new Error('The demo is on the website');
}
