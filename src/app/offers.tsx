import { Stack } from 'expo-router';
import { FlatList, StyleSheet } from 'react-native';

import { OfferRow } from '@/components/booking/PromoCode';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useOffers } from '@/lib/queries';

/**
 * tikmax's own live codes. Operators' codes appear at checkout on their own
 * trips, where they apply; listing them here would advertise discounts a
 * traveller cannot use on the route they want.
 */
export default function OffersScreen() {
  const { c } = useTheme();
  const { t } = useT();
  const { data, isLoading, refetch, isRefetching } = useOffers(null);

  if (isLoading) return <Loading />;

  return (
    <>
      <Stack.Screen options={{ title: t('offer.title') }} />
      <FlatList
        style={{ backgroundColor: c.canvas }}
        data={data ?? []}
        keyExtractor={(o) => String(o.id)}
        contentContainerStyle={styles.list}
        refreshing={isRefetching}
        onRefresh={refetch}
        ListEmptyComponent={<EmptyState icon="gift-outline" title={t('offer.none')} />}
        renderItem={({ item }) => <OfferRow offer={item} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
});
