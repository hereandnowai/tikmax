import { StyleSheet, Text, View } from 'react-native';

import { Loading } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { Stars } from '@/components/ui/Stars';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative } from '@/i18n';
import { useT } from '@/i18n/useT';
import { usePublicReviews } from '@/lib/queries';

/** What other travellers said about a company, before you board its coach. */
export function ReviewsSheet({
  operatorId,
  visible,
  onClose,
}: {
  operatorId: number;
  visible: boolean;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const { t, tn, lang } = useT();
  const { data, isLoading } = usePublicReviews(visible ? operatorId : null);

  return (
    <Sheet visible={visible} title={t('reviews.title')} onClose={onClose}>
      {isLoading || !data ? (
        <Loading />
      ) : (
        <>
          <View style={styles.summary}>
            <Text style={[styles.score, { color: c.ink }]}>{data.review_count ? data.rating.toFixed(1) : '—'}</Text>
            <View style={styles.summaryText}>
              <Stars value={data.review_count ? data.rating : 0} />
              <Text style={[styles.meta, { color: c.inkMuted }]}>
                {data.operator_name} · {tn('reviews.count', data.review_count)}
              </Text>
            </View>
          </View>

          {data.review_count ? (
            <View style={styles.bars}>
              {(['5', '4', '3', '2', '1'] as const).map((k) => {
                const n = data.distribution?.[k] ?? 0;
                return (
                  <View key={k} style={styles.barRow}>
                    <Text style={[styles.barLabel, { color: c.inkMuted }]}>{k}</Text>
                    <View style={[styles.barTrack, { backgroundColor: c.sectionFill }]}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${(100 * n) / data.review_count}%`, backgroundColor: c.accentAmber },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barLabel, { color: c.inkFaint }]}>{n}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={[styles.meta, { color: c.inkMuted }]}>{t('reviews.none')}</Text>
          )}

          {data.reviews.map((r) => (
            <View key={r.id} style={[styles.review, { borderTopColor: c.rule }]}>
              <View style={styles.reviewHead}>
                <Stars value={r.rating} size={14} />
                <Text style={[styles.meta, { color: c.inkFaint }]}>
                  {r.author} · {formatRelative(new Date(r.created_at), lang)}
                </Text>
              </View>
              <Text style={[styles.meta, { color: c.inkMuted }]}>{r.route}</Text>
              {r.comment ? <Text style={[styles.comment, { color: c.inkBody }]}>{r.comment}</Text> : null}
            </View>
          ))}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  score: { fontSize: FontSize.xxxl, fontFamily: Fonts.monoBold },
  summaryText: { flex: 1, gap: 4 },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  bars: { gap: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  barLabel: { width: 18, fontSize: FontSize.xs, fontFamily: Fonts.mono, textAlign: 'center' },
  barTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  review: { gap: 4, paddingTop: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  reviewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  comment: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
});
