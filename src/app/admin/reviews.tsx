import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Stars } from '@/components/ui/Stars';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminReviews, useModerateReview } from '@/lib/queries';
import type { AdminReview } from '@/types/domain';

type Tab = 'ALL' | 'LOW' | 'HIDDEN';

/**
 * Review moderation. A review is hidden, never deleted, and the author is told
 * why. Low ratings get their own tab because they are the ones an operator
 * will ask about — and the ones most worth reading.
 */
export default function AdminReviewsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Reviews />
    </RoleGuard>
  );
}

function Reviews() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const [tab, setTab] = useState<Tab>('ALL');
  const { data, isLoading, refetch, isRefetching } = useAdminReviews(
    tab === 'HIDDEN' ? 'HIDDEN' : null,
    tab === 'LOW' ? 2 : null,
    true,
  );
  const moderate = useModerateReview();
  const [hiding, setHiding] = useState<AdminReview | null>(null);
  const [note, setNote] = useState('');

  async function act(review: AdminReview, hide: boolean, reason?: string) {
    try {
      await moderate.mutateAsync({ reviewId: review.id, hide, note: reason });
      setHiding(null);
      setNote('');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Segmented
        options={[
          { key: 'ALL', label: t('common.all') },
          { key: 'LOW', label: t('admin.lowRatings') },
          { key: 'HIDDEN', label: t('reviews.hidden') },
        ]}
        value={tab}
        onChange={setTab}
      />
      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(r) => String(r.id)}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          ListEmptyComponent={<EmptyState icon="star-outline" title={t('common.empty')} />}
          renderItem={({ item }) => (
            <Card style={styles.card}>
              <View style={styles.head}>
                <Stars value={item.rating} size={14} />
                <Pill
                  label={item.status === 'HIDDEN' ? t('reviews.hidden') : t('reviews.published')}
                  tone={item.status === 'HIDDEN' ? 'warning' : 'success'}
                />
                <View style={styles.spacer} />
                <Text style={[styles.when, { color: c.inkFaint }]}>{formatRelative(new Date(item.created_at), lang)}</Text>
              </View>
              <Text style={[styles.meta, { color: c.ink }]}>
                {item.operator_name} · {item.route}
              </Text>
              <Text style={[styles.meta, { color: c.inkMuted }]}>
                {item.author} · {item.pnr}
              </Text>
              {item.comment ? <Text style={[styles.comment, { color: c.inkBody }]}>{item.comment}</Text> : null}
              {item.moderation_note ? (
                <Text style={[styles.meta, { color: c.warning }]}>{item.moderation_note}</Text>
              ) : null}
              <View style={styles.actions}>
                {item.status === 'HIDDEN' ? (
                  <Button title={t('admin.reviewRestore')} variant="outline" size="sm" onPress={() => act(item, false)} />
                ) : (
                  <Button
                    title={t('admin.reviewHide')}
                    variant="ghost"
                    size="sm"
                    onPress={() => {
                      setNote('');
                      setHiding(item);
                    }}
                  />
                )}
              </View>
            </Card>
          )}
        />
      )}

      <Sheet
        visible={!!hiding}
        title={t('admin.reviewHide')}
        onClose={() => setHiding(null)}
        footer={
          <Button
            title={t('admin.reviewHide')}
            variant="danger"
            onPress={() => hiding && act(hiding, true, note.trim())}
            disabled={!note.trim()}
            loading={moderate.isPending}
            block
          />
        }>
        {hiding?.comment ? <Text style={[styles.comment, { color: c.inkBody }]}>“{hiding.comment}”</Text> : null}
        <Field label={t('admin.hideReason')} value={note} onChangeText={setNote} multiline maxLength={300} />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  spacer: { flex: 1 },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  when: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  comment: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
});
