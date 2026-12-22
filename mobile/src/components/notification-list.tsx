import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { T } from '@/components/ui';
import { HT } from '@/constants/theme';
import { api, type NotificationItem } from '@/lib/api';
import { useLive } from '@/lib/live';

/** "2m", "3h", "Dec 14": short enough for a dropdown row. */
export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Loads your notifications (marking them read once seen) and keeps them live. */
export function useNotifications() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const load = useCallback(() => {
    api<{ data: NotificationItem[] }>('/v1/notifications').then((r) => {
      setItems(r.data);
      if (r.data.some((n) => !n.read)) api('/v1/notifications/read', { body: {} }).catch(() => {});
    }).catch(() => setItems((cur) => cur ?? []));
  }, []);
  useEffect(load, [load]);
  useLive(load);
  return { items, load };
}

/** The rows, shared by the Notifications page (phones) and the bell's dropdown (website). */
export function NotificationRows({ items, limit, onOpen, compact }: { items: NotificationItem[] | null; limit?: number; onOpen?: () => void; compact?: boolean }) {
  if (items && items.length === 0) {
    return <T v="muted" style={{ paddingVertical: 24, paddingHorizontal: 12, textAlign: 'center' }}>Nothing yet. When someone adds an expense with you in it, you'll see it here.</T>;
  }
  const shown = (items ?? []).slice(0, limit ?? Infinity);
  return (
    <>
      {shown.map((n, i) => (
        <Pressable key={n.id} accessibilityRole={n.data.route ? 'link' : 'text'} disabled={!n.data.route}
          onPress={() => { if (!n.data.route) return; onOpen?.(); router.push(n.data.route as Href); }}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: compact ? 11 : 12, paddingHorizontal: compact ? 16 : 0,
            backgroundColor: !n.read && compact ? `${HT.color.brandTint}88` : 'transparent', opacity: pressed ? 0.7 : 1,
            borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: HT.color.hairline })}>
          <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: n.read ? 'transparent' : HT.color.brand }} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'baseline' }}>
              <T v="strong" style={{ flex: 1, fontSize: compact ? 14.5 : undefined }} numberOfLines={compact ? 1 : undefined}>{n.title}</T>
              {compact ? <T v="small">{ago(n.created_at)}</T> : null}
            </View>
            <T v="muted" style={compact ? { fontSize: 13.5, lineHeight: 19 } : undefined} numberOfLines={compact ? 2 : undefined}>{n.body}</T>
            {compact ? null : <T v="small">{new Date(n.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</T>}
          </View>
        </Pressable>
      ))}
    </>
  );
}
