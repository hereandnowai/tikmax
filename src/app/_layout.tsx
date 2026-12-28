import {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  IBMPlexSans_700Bold,
} from '@expo-google-fonts/ibm-plex-sans';
import { JetBrainsMono_500Medium, JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono';
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { createSessionFromUrl, useSession } from '@/lib/auth';
import { isNetworkError } from '@/lib/errors';

SplashScreen.preventAutoHideAsync().catch(() => {
  // Already hidden, or hiding is unsupported on this platform. Not fatal.
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Mobile data across these corridors drops out constantly. Retry a
      // network failure a couple of times; never retry a refusal from the
      // database, because a 403 will still be a 403 on the third attempt.
      retry: (failureCount, error) => isNetworkError(error) && failureCount < 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: { retry: false },
  },
});

/** Let React Query know the app woke up, so lists refresh on return. */
function onAppStateChange(status: AppStateStatus) {
  if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
}

export default function RootLayout() {
  const session = useSession();
  const url = Linking.useURL();

  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_700Bold,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
  });

  // If the OAuth browser hands control back by deep link rather than through
  // openAuthSessionAsync, turn that URL into a session too.
  useEffect(() => {
    if (url?.includes('auth/callback')) {
      createSessionFromUrl(url).catch(() => {
        // The sign-in screen surfaces the failure; nothing useful to do here.
      });
    }
  }, [url]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', onAppStateChange);
    return () => sub.remove();
  }, []);

  // Web fonts can fail behind a captive portal. A missing face is a cosmetic
  // problem; a splash screen that never lifts is not, so we carry on either way.
  const ready = session !== undefined && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemedNavigator signedIn={!!session} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/**
 * Navigation lives below the providers because the header colours, and the
 * three route groups, both depend on hooks — the theme and the translator.
 */
function ThemedNavigator({ signedIn }: { signedIn: boolean }) {
  const { c, isDark } = useTheme();
  const { t } = useT();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.canvas).catch(() => {});
  }, [c.canvas]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'light'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.primary },
          headerTintColor: '#fff',
          headerTitleStyle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17 },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: c.canvas },
        }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

          <Stack.Screen name="country-picker" options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="city-picker" options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
          <Stack.Screen name="notifications" options={{ title: t('notif.title') }} />
          <Stack.Screen name="offers" options={{ title: t('offer.title') }} />

          <Stack.Screen name="search/results" />
          <Stack.Screen name="trip/[tripId]/seats" options={{ title: t('seats.title') }} />
          <Stack.Screen name="trip/[tripId]/points" options={{ title: t('points.title') }} />
          <Stack.Screen name="trip/[tripId]/passengers" options={{ title: t('passengers.title') }} />
          <Stack.Screen name="trip/[tripId]/review" options={{ title: t('review.title') }} />
          <Stack.Screen name="trip/[tripId]/payment" options={{ title: t('payment.title') }} />

          {/* No gesture back: the booking exists, going "back" to payment would lie. */}
          <Stack.Screen
            name="booking/[bookingId]/confirmation"
            options={{ headerShown: false, gestureEnabled: false }}
          />
          <Stack.Screen name="booking/[bookingId]/index" options={{ title: t('ticket.title') }} />

          {/* Back-office areas. Each one re-checks the caller's role on entry;
              the guard here only decides whether the route is reachable. */}
          <Stack.Screen name="operator" options={{ headerShown: false }} />
          <Stack.Screen name="admin" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
