import { Stack } from 'expo-router';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

/**
 * The bus owner's area.
 *
 * `onboarding` sits outside the guard on purpose: a traveller who has not yet
 * registered a company has the PASSENGER role, and that is exactly who the
 * application form is for.
 */
export default function OperatorLayout() {
  const { c } = useTheme();
  const { t } = useT();

  const screenOptions = {
    headerStyle: { backgroundColor: c.primary },
    headerTintColor: '#fff',
    headerTitleStyle: { fontFamily: Fonts.display, fontSize: 17 },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: c.canvas },
  };

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="onboarding" options={{ title: t('op.onboardTitle') }} />
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="fleet" options={{ title: t('op.fleet') }} />
      <Stack.Screen name="trips" options={{ title: t('op.trips') }} />
      <Stack.Screen name="manifest" options={{ title: t('op.manifest') }} />
      <Stack.Screen name="crew" options={{ title: t('op.crew') }} />
      <Stack.Screen name="offers" options={{ title: t('op.offers') }} />
      <Stack.Screen name="policy" options={{ title: t('op.policy') }} />
      <Stack.Screen name="reviews" options={{ title: t('op.reviews') }} />
      <Stack.Screen name="reports" options={{ title: t('op.reports') }} />
    </Stack>
  );
}
