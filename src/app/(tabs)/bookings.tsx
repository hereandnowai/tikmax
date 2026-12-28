import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { TicketCard, bookingPhase, type BookingPhase } from '@/components/booking/TicketCard';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { GradientHeader, Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { errorMessage } from '@/lib/errors';
import { useMyBookings } from '@/lib/queries';

export default function BookingsScreen() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const [tab, setTab] = useState<BookingPhase>('upcoming');
  const { data, isLoading, error, refetch, isRefetching } = useMyBookings();

  const counts = useMemo(() => {
    const out = { upcoming: 0, completed: 0, cancelled: 0 };
    for (const b of data ?? []) out[bookingPhase(b)] += 1;
    return out;
  }, [data]);

  const list = useMemo(() => {
    const items = (data ?? []).filter((b) => bookingPhase(b) === tab);
    // Upcoming reads soonest-first; history reads newest-first.
    return tab === 'upcoming' ? [...items].sort((a, b) => a.travel_date.localeCompare(b.travel_date)) : items;
  }, [data, tab]);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <GradientHeader title={t('bookings.title')} />
      <Segmented
        options={[
          { key: 'upcoming', label: t('bookings.upcoming'), badge: counts.upcoming || undefined },
          { key: 'completed', label: t('bookings.completed') },
          { key: 'cancelled', label: t('bookings.cancelled') },
        ]}
        value={tab}
        onChange={setTab}
      />

      {isLoading ? (
        <Loading />
      ) : error ? (
        <EmptyState icon="cloud-offline" title={t('bookings.loadFailed')} message={errorMessage(error, lang)}>
          <Button title={t('common.retry')} variant="outline" onPress={() => refetch()} block />
        </EmptyState>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          renderItem={({ item }) => (
            <TicketCard
              booking={item}
              onPress={() => router.push({ pathname: '/booking/[bookingId]', params: { bookingId: item.id } })}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="ticket-outline"
              title={
                tab === 'upcoming'
                  ? t('bookings.noneUpcoming')
                  : tab === 'completed'
                    ? t('bookings.noneCompleted')
                    : t('bookings.noneCancelled')
              }
              message={tab === 'upcoming' ? t('bookings.noneUpcomingBody') : undefined}>
              {tab === 'upcoming' ? (
                <Button title={t('bookings.bookBus')} onPress={() => router.navigate('/')} block />
              ) : null}
            </EmptyState>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { paddingVertical: Spacing.md, flexGrow: 1 },
});
