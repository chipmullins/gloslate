import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { paused } from '@/lib/paused';

// Release builds always reach the live server, even if no .env file was picked up.
// The web app (app.gloslate.app) is served by the API server itself, so it
// calls the API on its own origin: no cross-site requests.
const BASE = Platform.OS === 'web' && !__DEV__
  ? ''
  : process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? 'http://localhost:3000' : 'https://api.gloslate.app');
const TOKEN_KEY = 'tabitat.session';


/** Why the server last signed you out, when it said (e.g. "demo_expired"), so sign-in can explain. */
export const signOutReason: { code: string | null } = { code: null };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// SecureStore is native-only. On the web the sign-in lives in this site's
// storage (the page's strict content policy keeps other scripts out); if
// storage is blocked (private mode), it lasts until the tab closes.
let memoryToken: string | null = null;
const webStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export const tokenStore = {
  async get() {
    if (Platform.OS === 'web') {
      try { return webStorage()?.getItem(TOKEN_KEY) ?? memoryToken; } catch { return memoryToken; }
    }
    return SecureStore.getItemAsync(TOKEN_KEY);
  },
  async set(token: string | null) {
    if (Platform.OS === 'web') {
      memoryToken = token;
      try {
        if (token) webStorage()?.setItem(TOKEN_KEY, token);
        else webStorage()?.removeItem(TOKEN_KEY);
      } catch { /* memory only */ }
      return;
    }
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  },
};

/** Is Gloslate paused? (Polled by the paused screen; always answers.) */
export async function fetchStatus(): Promise<{ paused: boolean; message?: string; since?: string } | null> {
  try {
    const res = await fetch(`${BASE}/status`, { headers: { Accept: 'application/json' } });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const token = init.token === undefined ? await tokenStore.get() : init.token;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach Gloslate. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (res.status === 503 && data.code === 'paused') paused.set({ message: data.message ?? data.error, since: data.since });
  if (res.status === 401 && data.code) signOutReason.code = data.code;
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong. Try again.');
  return data as T;
}

// ---- Shapes returned by the API ----

export type Handles = { venmo?: string; cashapp?: string; zelle?: string };

export type Member = {
  id: string;
  display_name: string;
  /** Their profile photo (short-lived link), if they set one. */
  photo_url?: string | null;
  moved_in_on?: string | null;
  moved_out_on?: string | null;
  auto_remind?: boolean;
  remind_threshold_cents?: number;
  remind_after_days?: number;
  reminder_tone?: 'gentle' | 'plain' | 'cheeky';
  first_name: string;
  placeholder: boolean;
  former: boolean;
  you: boolean;
  handles: Handles;
};

export type Balance = { net_cents: number; with: { member_id: string; cents: number }[] };

/** A home (people who live together) or a group (a trip, dinners, friends). */
export type HouseholdKind = 'home' | 'group';
export type HouseholdSummary = {
  id: string; kind: HouseholdKind; name: string; member_count: number; balance: Balance; created_at?: string;
  /** First names of everyone else in it (up to 5). */
  people?: string[];
  /** Marked paid to you, waiting on you to confirm. */
  to_confirm_cents?: number;
};
/** One payment in the quickest way to settle everyone up. */
export type Transfer = { from_member_id: string; to_member_id: string; cents: number };

export type Household = HouseholdSummary & {
  me: Member;
  members: Member[];
  simplify_debts: boolean;
  statement_day: number;
  settle_plan: Transfer[];
  who_paid?: import('@/components/settle-map').WhoPaidRow[];
  total_spent_cents: number;
};

export type User = {
  id: string;
  first_name: string;
  last_name?: string | null;
  email: string | null;
  phone: string | null;
  time_zone: string;
  quiet_start_hour: number;
  quiet_end_hour: number;
  face_id_lock: boolean;
  notification_prefs: Record<string, 'on' | 'off' | 'daily'>;
  /** Set once onboarding is done (any path, including friends-only). Older servers don't send it. */
  onboarded_at?: string | null;
  /** Clean slate moment: full screen (default), a card at the top, or a bottom sheet. */
  celebration_style?: 'full' | 'card' | 'sheet';
  /** Short-lived link to your profile photo (null: initial). */
  photo_url?: string | null;
  /** You signed in with Glofly and it has a photo you can use. */
  glofly_photo?: boolean;
  /** "Try the demo": a throwaway account that ends at demo_expires_at. */
  demo?: boolean;
  demo_expires_at?: string | null;
  /** Where the demo's "What to try" guide links (demo users only). */
  demo_tour?: { home_id?: string; roommate_id?: string; roommate_name?: string; pending_payment_id?: string; statement_id?: string;
    friend_tab_id?: string; trip_id?: string; request_url?: string;
    owe_tab_id?: string; owe_member_id?: string; owe_to_id?: string; owe_name?: string } | null;
  identities: { id: string; provider: string; email?: string | null; label?: string | null; added_at?: string; last_used_at?: string | null }[];
};

/** Someone you've added: charge or pay them in the app, no links. */
/** Where you stand with one person across every tab you share (positive: they owe you). */
export type PersonNet = {
  user_id: string; first_name: string; last_initial?: string | null; photo_url?: string | null; net_cents: number; tab_count: number;
  /** You marked this much paid; waiting on them to confirm (already left out of net_cents). */
  waiting_cents?: number;
  /** They marked this much paid; waiting on you to confirm (already left out of net_cents). */
  to_confirm_cents?: number;
  tabs: { household_id: string; name: string; kind: string; member_id: string; cents: number; waiting_cents?: number; to_confirm_cents?: number }[];
};
export type Friend = { user_id: string; first_name: string; last_initial?: string; photo_url?: string | null; tab_id: string | null; net_cents: number };

export type SignInResult =
  | { status: 'signed_in'; token: string; new_user: boolean; user: User }
  | { status: 'link_offer'; link_token: string; existing_methods: string[] };

export type InvitePreview = {
  open: boolean;
  kind?: HouseholdKind;
  noun?: 'home' | 'tab' | 'group';
  household_name: string;
  inviter: string;
  for_member_id: string | null;
  spots: { id: string; first_name: string }[];
  members: string[];
};

export type Expense = {
  id: string;
  household_id?: string;
  amount_cents: number;
  description: string;
  category: string;
  spent_on: string;
  payer_id: string;
  created_by_id: string;
  split_kind: 'equal' | 'percent' | 'exact' | 'shares';
  split_weights: Record<string, number>;
  urgency: 'soon' | 'tab';
  note: string | null;
  shares: { member_id: string; cents: number }[];
  /** Who paid how much; one entry unless several people chipped in. */
  payers?: { member_id: string; cents: number }[];
  effect_for_me_cents: number;
  edited: boolean;
  deleted: boolean;
  has_receipt?: boolean;
  itemization?: { items: { name: string; cents: number; member_ids: string[] }[]; tax_cents: number; tip_cents: number } | null;
  can_edit: boolean;
  created_at: string;
  history?: { kind: string; actor_member_id: string | null; at: string; data: Record<string, any> }[];
};

export const CATEGORIES: { key: string; label: string }[] = [
  { key: 'food', label: 'Food' },
  { key: 'groceries', label: 'Groceries' },
  { key: 'household', label: 'Household' },
  { key: 'utilities', label: 'Utilities' },
  { key: 'rent', label: 'Rent' },
  { key: 'other', label: 'Other' },
];
export const categoryLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? 'Other';

export type Bill = {
  id: string; name: string; kind: 'fixed' | 'variable'; amount_cents: number | null; due_day: number;
  post_days_early: number; category: string; payer_id: string; you_pay: boolean; can_manage: boolean; participant_ids: string[];
};
export type BillCycle = {
  id: string; bill_id: string; name: string; kind: 'fixed' | 'variable'; due_on: string;
  status: 'upcoming' | 'waiting' | 'posted' | 'skipped'; amount_cents: number | null; payer_id: string;
  you_pay: boolean; can_manage: boolean; missing: boolean; hint_cents: number | null; overridden: boolean;
};
export type Payment = {
  id: string; household_id?: string; from_member_id: string; to_member_id: string; amount_cents: number; method: string;
  status: 'pending' | 'confirmed' | 'disputed'; note: string | null; marked_at: string; confirmed_at: string | null;
  auto_confirm_at: string | null; auto_confirmed: boolean; you_sent: boolean; you_received: boolean;
  can_confirm: boolean; can_dispute: boolean;
  thread?: { kind: string; actor_member_id: string | null; at: string; note: string | null }[];
};
/** A payment in a tab's ledger (GET …/payment_log), with where the slate stood right after it:
 *  positive = they owe you, negative = you owe them, 0 = clean slate, null = questioned. "tab" = your whole position. */
export type PaymentLogRow = Payment & { other_member_id: string; slate_after_cents: number | null; slate_scope: 'pair' | 'tab' };
export type BreakdownItem = {
  expense_id: string; description: string; category: string; spent_on: string; payer_id: string;
  cents: number; paid_cents: number; status: 'open' | 'partial' | 'paid';
};
export type Breakdown = { net_cents: number; credit_cents: { theirs: number; mine: number }; items: BreakdownItem[]; payments: Payment[] };
export type PayInfo = {
  amount_cents: number; dollars: string; memo: string; to_first_name: string;
  links: { venmo?: { app: string; web: string }; cashapp?: { app: string; web: string }; zelle?: { copy: string; amount: string } };
};
export type StatementSummary = { id: string; title: string; period_start: string; period_end: string; summary: string };
export type Statement = StatementSummary & {
  you: string;
  data: {
    names: Record<string, string>;
    expenses: { id: string; description: string; category: string; spent_on: string; amount_cents: number; payer_id: string; shares: Record<string, number> }[];
    payments: { id: string; from: string; to: string; amount_cents: number; method: string; confirmed_at: string }[];
    adjustments: { expense_id: string; kind: string; description: string; before_cents: number | null; after_cents: number | null }[];
    totals: { spent_cents: number; paid_by: Record<string, number>; share_of: Record<string, number>; settled_cents: number };
    transfers: { from: string; to: string; cents: number }[];
  };
};
export type NotificationItem = { id: string; kind: string; title: string; body: string; data: { route?: string; clean_slate?: { with_name: string; amount_cents: number; payment_id: string } }; created_at: string; read: boolean };

export const API_BASE = BASE;

/** Attaches a receipt photo to an expense (multipart upload). */
/**
 * Sends a picked or taken image as multipart field `file`. Expo's fetch can't send
 * React Native's `{ uri }` form parts, so phones use the native uploader instead.
 */
async function uploadImage<T>(path: string, uri: string, mime: string | null | undefined, fallback: string): Promise<T> {
  const token = await tokenStore.get();
  const lower = uri.toLowerCase().split('?')[0];
  const type = mime && /^image\/(jpeg|png|webp|hei[cf])$/.test(mime) ? mime
    : lower.endsWith('.png') ? 'image/png' : /\.hei[cf]$/.test(lower) ? 'image/heic' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  const url = `${API_BASE}${path}`;
  if (Platform.OS === 'web') {
    const form = new FormData();
    form.append('file', await (await fetch(uri)).blob(), `image.${type.split('/')[1]}`);
    const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body.error ?? fallback);
    return body as T;
  }
  const res = await uploadAsync(url, uri, {
    httpMethod: 'POST', uploadType: FileSystemUploadType.MULTIPART, fieldName: 'file', mimeType: type,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  let body: { error?: string } = {};
  try { body = JSON.parse(res.body); } catch { /* not JSON */ }
  if (res.status < 200 || res.status >= 300) throw new ApiError(res.status, body.error ?? fallback);
  return body as T;
}

/** Sets your profile photo from a picked or taken image. */
export function uploadPhoto(uri: string, mime?: string | null): Promise<User> {
  return uploadImage<User>('/v1/me/photo', uri, mime, "Couldn't save the photo.");
}

export async function uploadReceipt(expenseId: string, uri: string) {
  await uploadImage(`/v1/expenses/${expenseId}/receipt`, uri, null, "Couldn't upload the receipt.");
}
