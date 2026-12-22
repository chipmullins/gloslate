import { useFocusEffect } from 'expo-router';
import { View } from 'react-native';

import { NotificationRows, useNotifications } from '@/components/notification-list';
import { Card, PageHeader, Screen } from '@/components/ui';
import { HT } from '@/constants/theme';
import { goBack } from '@/lib/nav';

/** Phones get a page; on a computer the bell opens a dropdown (WebTopNav). Links to /notifications still land here. */
export default function Notifications() {
  const { items, load } = useNotifications();
  useFocusEffect(load);
  return (
    <Screen maxWidth={HT.maxWidth.form}>
      <View style={{ gap: 18 }}>
        <PageHeader title="Notifications" onBack={() => goBack()} />
        <Card style={{ paddingVertical: 4 }}><NotificationRows items={items} /></Card>
      </View>
    </Screen>
  );
}
