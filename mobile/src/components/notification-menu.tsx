import { router, type Href } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';

import { NotificationBell } from '@/components/confirm-payments';
import { NotificationRows, useNotifications } from '@/components/notification-list';
import { T } from '@/components/ui';
import { HT } from '@/constants/theme';

function Panel({ onClose, top, right }: { onClose: () => void; top: number; right: number }) {
  const { items } = useNotifications();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close notifications" onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View accessibilityRole="menu" accessibilityLabel="Notifications"
        style={{ position: 'absolute', top, right, width: 400, maxHeight: 520, borderRadius: 20, overflow: 'hidden',
          backgroundColor: HT.color.surface, borderWidth: 1, borderColor: HT.color.hairline,
          shadowColor: '#140C18', shadowOpacity: 0.22, shadowRadius: 30, shadowOffset: { width: 0, height: 14 } }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 }}>
          <T v="heading" accessibilityRole="header" style={{ flex: 1, fontSize: 17 }}>Notifications</T>
        </View>
        <View style={{ borderTopWidth: 1, borderTopColor: HT.color.hairline, flexShrink: 1, overflow: 'scroll' as 'hidden' }}>
          <NotificationRows compact items={items} limit={8} onOpen={onClose} />
        </View>
        {items && items.length > 0 ? (
          <Pressable accessibilityRole="link" onPress={() => { onClose(); router.push('/notifications' as Href); }}
            style={({ pressed }) => ({ paddingVertical: 13, alignItems: 'center', borderTopWidth: 1, borderTopColor: HT.color.hairline, opacity: pressed ? 0.7 : 1 })}>
            <T v="strong" style={{ color: HT.color.brand, fontSize: 14 }}>See all</T>
          </Pressable>
        ) : null}
      </View>
    </Modal>
  );
}

/** The website's bell: opens a dropdown under it instead of a page. */
export function NotificationMenu({ unread, onDark }: { unread: number; onDark?: boolean }) {
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const open = () => anchor.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
    setAt({ top: y + h + 10, right: Math.max(12, (typeof window !== 'undefined' ? window.innerWidth : 0) - x - w - 4) });
  });
  return (
    <View ref={anchor} collapsable={false}>
      <NotificationBell unread={at ? 0 : unread} onDark={onDark} onPress={() => (at ? setAt(null) : open())} expanded={!!at} />
      {at ? <Panel top={at.top} right={at.right} onClose={() => setAt(null)} /> : null}
    </View>
  );
}
