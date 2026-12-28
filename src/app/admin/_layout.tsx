import { Stack } from 'expo-router';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

export default function AdminLayout() {
  const { c } = useTheme();
  const { t } = useT();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontFamily: Fonts.display, fontSize: 17 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: c.canvas },
      }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="operators" options={{ title: t('admin.operators') }} />
      <Stack.Screen name="users" options={{ title: t('admin.users') }} />
      <Stack.Screen name="audit" options={{ title: t('admin.audit') }} />
      <Stack.Screen name="bookings" options={{ title: t('admin.bookings') }} />
      <Stack.Screen name="payments" options={{ title: t('admin.payments') }} />
      <Stack.Screen name="refunds" options={{ title: t('admin.refunds') }} />
      <Stack.Screen name="trips" options={{ title: t('admin.trips') }} />
      <Stack.Screen name="cities" options={{ title: t('admin.cities') }} />
      <Stack.Screen name="offers" options={{ title: t('admin.offers') }} />
      <Stack.Screen name="reviews" options={{ title: t('admin.reviews') }} />
      <Stack.Screen name="broadcast" options={{ title: t('admin.broadcast') }} />
      <Stack.Screen name="reports" options={{ title: t('admin.reports') }} />
      <Stack.Screen name="settings" options={{ title: t('admin.settings') }} />
    </Stack>
  );
}
