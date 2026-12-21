import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';

import { recognizeReceipt } from '../../modules/receipt-text/src';
import { parseReceipt, type ParsedReceipt } from '@/lib/receipt';

/** Take or pick a receipt photo, then read it on the device. */
export type ScanResult = { uri: string; parsed: ParsedReceipt | null };

export async function scanReceipt(source: 'camera' | 'library'): Promise<ScanResult | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Gloslate needs the camera to scan receipts. You can turn it on in Settings.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsEditing: false };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const uri = res.assets[0].uri;
  const lines = await recognizeReceipt(uri).catch(() => null);
  return { uri, parsed: lines ? parseReceipt(lines) : null };
}

let pending: ScanResult | null = null;
/** A scan taken from a Scan button outside Add, waiting for Add to pick it up. */
export const pendingScan = { take: () => { const p = pending; pending = null; return p; } };

/**
 * Scan buttons (Home's Scan, Quick add's Scan a receipt): open the camera
 * right away, in the tap itself (the website's photo picker only opens from a
 * tap), then land on Add with the receipt already read. Cancel stays put.
 */
export async function startScan(onError: (message: string) => void, hid?: string) {
  try {
    const r = await scanReceipt('camera');
    if (!r) return;
    pending = r;
    router.push(`/add?scanned=1${hid ? `&hid=${hid}` : ''}` as Href);
  } catch (e) {
    onError(e instanceof Error ? e.message : "Couldn't scan that receipt.");
  }
}
