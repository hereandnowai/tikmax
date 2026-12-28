import { FlatList, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Stars } from '@/components/ui/Stars';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useOperatorMe, useOperatorReviews } from '@/lib/queries';

/** What travellers said. Hidden reviews are shown with the moderator's reason. */
export default function OperatorReviewsScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Reviews />
    </RoleGuard>
  );
}

function Reviews() {
  const { c } = useTheme();
  const { t, tn, dateShort } = useT();
  const { data: operator } = useOperatorMe();
  const { data, isLoading, refetch, isRefetching } = useOperatorReviews(true);

  if (isLoading) return <Loading />;

  return (
    <FlatList
      style={{ backgroundColor: c.canvas }}
      data={data ?? []}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={styles.list}
      refreshing={isRefetching}
      onRefresh={refetch}
      ListHeaderComponent={
        operator ? (
          <Card style={styles.summary}>
            <Text style={[styles.score, { color: c.ink }]}>{operator.review_count ? operator.rating.toFixed(1) : '—'}</Text>
            <View style={styles.summaryText}>
              <Stars value={operator.review_count ? operator.rating : 0} />
              <Text style={[styles.meta, { color: c.inkMuted }]}>{tn('reviews.count', operator.review_count)}</Text>
            </View>
          </Card>
        ) : null
      }
      ListEmptyComponent={<EmptyState icon="star-outline" title={t('reviews.none')} />}
      renderItem={({ item }) => (
        <Card style={[styles.card, item.status === 'HIDDEN' && { opacity: 0.65 }]}>
          <View style={styles.head}>
            <Stars value={item.rating} size={14} />
            <Text style={[styles.meta, { color: c.inkFaint }]}>
              {item.author} · {dateShort(item.travel_date)}
            </Text>
          </View>
          <Text style={[styles.meta, { color: c.inkMuted }]}>
            {item.route} · {item.pnr}
          </Text>
          {item.comment ? <Text style={[styles.comment, { color: c.inkBody }]}>{item.comment}</Text> : null}
          {item.status === 'HIDDEN' ? (
            <Pill label={`${t('reviews.hidden')} · ${item.moderation_note ?? ''}`} tone="warning" />
          ) : null}
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginHorizontal: 0 },
  score: { fontSize: FontSize.xxxl, fontFamily: Fonts.monoBold },
  summaryText: { gap: 4 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  comment: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
});
