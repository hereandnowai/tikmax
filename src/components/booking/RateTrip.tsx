import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Stars } from '@/components/ui/Stars';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useMyReview, useSubmitReview } from '@/lib/queries';

/**
 * Rating a completed journey, on the ticket itself. The ticket is where a
 * traveller already is after the trip; a separate "reviews" screen is one
 * nobody would find.
 */
export function RateTrip({ bookingId }: { bookingId: string }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const { data: review, isLoading } = useMyReview(bookingId, true);
  const submit = useSubmitReview();

  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');

  if (isLoading) return null;

  if (review?.status === 'HIDDEN') {
    return (
      <Banner tone="warning" title={t('reviews.yours')} message={t('reviews.hiddenNote', { note: review.moderation_note ?? '—' })} />
    );
  }

  if (review && !editing) {
    return (
      <Card style={styles.card}>
        <Text style={[styles.title, { color: c.ink }]}>{t('reviews.yours')}</Text>
        <Stars value={review.rating} />
        {review.comment ? <Text style={[styles.body, { color: c.inkBody }]}>{review.comment}</Text> : null}
        <View style={styles.actions}>
          <Button
            title={t('common.edit')}
            variant="ghost"
            size="sm"
            onPress={() => {
              setRating(review.rating);
              setComment(review.comment ?? '');
              setEditing(true);
            }}
          />
        </View>
      </Card>
    );
  }

  async function send() {
    try {
      await submit.mutateAsync({ bookingId, rating, comment: comment.trim() });
      setEditing(false);
      showAlert(t('reviews.thanks'), '');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: c.ink }]}>{t('reviews.rateTitle')}</Text>
      <Text style={[styles.body, { color: c.inkMuted }]}>{t('reviews.rateHint')}</Text>
      <Stars value={rating} onChange={setRating} size={30} />
      {rating > 0 ? (
        <>
          <Field
            label={t('reviews.commentLabel')}
            value={comment}
            onChangeText={setComment}
            multiline
            maxLength={1000}
          />
          <Button title={t('reviews.submit')} onPress={send} loading={submit.isPending} block />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  title: { fontSize: FontSize.md, fontFamily: Fonts.display },
  body: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  actions: { alignItems: 'flex-start' },
});
