import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { FontSize, Fonts, HIT_SLOP, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative, type TranslationKey } from '@/i18n';
import { useT, type Translator } from '@/i18n/useT';
import { useMarkNotificationsRead, useNotifications } from '@/lib/queries';
import type { AppNotification, NotificationKind } from '@/types/domain';
import type { CurrencyCode } from '@/constants/geography';

const ICON: Record<NotificationKind, keyof typeof Ionicons.glyphMap> = {
  BOOKING_CONFIRMED: 'ticket-outline',
  BOOKING_CANCELLED: 'close-circle-outline',
  REFUND_PROCESSED: 'cash-outline',
  REFUND_FAILED: 'alert-circle-outline',
  OPERATOR_APPROVED: 'checkmark-circle-outline',
  OPERATOR_REJECTED: 'close-circle-outline',
  OPERATOR_SUSPENDED: 'pause-circle-outline',
  OPERATOR_REINSTATED: 'play-circle-outline',
  REVIEW_HIDDEN: 'eye-off-outline',
  BROADCAST: 'megaphone-outline',
};

/**
 * The inbox.
 *
 * System notifications arrive as a kind plus data and are worded here, in the
 * reader's language — the server never has to know whether they read French.
 * Opening the screen marks everything read: the badge counts what you have
 * not seen, not what you have not tapped.
 */
export default function NotificationsScreen() {
  const { c } = useTheme();
  const tr = useT();
  const { t, lang } = tr;
  const { data, isLoading, refetch, isRefetching } = useNotifications(true);
  const markRead = useMarkNotificationsRead();

  const hasUnread = !!data?.some((n) => !n.read_at);
  useEffect(() => {
    if (hasUnread) markRead.mutate(null);
  }, [hasUnread]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Loading />;

  return (
    <>
      <Stack.Screen options={{ title: t('notif.title') }} />
      <FlatList
        style={{ backgroundColor: c.canvas }}
        data={data ?? []}
        keyExtractor={(n) => String(n.id)}
        contentContainerStyle={styles.list}
        refreshing={isRefetching}
        onRefresh={refetch}
        ListEmptyComponent={<EmptyState icon="notifications-outline" title={t('notif.empty')} message={t('notif.emptyBody')} />}
        renderItem={({ item }) => {
          const { title, body } = describe(item, tr);
          const bookingId = typeof item.data?.booking_id === 'string' ? item.data.booking_id : null;
          return (
            <Pressable
              disabled={!bookingId}
              onPress={() => bookingId && router.push({ pathname: '/booking/[bookingId]', params: { bookingId } })}
              hitSlop={HIT_SLOP}
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: c.rule, backgroundColor: item.read_at ? c.canvas : c.primaryFill },
                pressed && { opacity: 0.85 },
              ]}>
              <Ionicons name={ICON[item.kind] ?? 'notifications-outline'} size={22} color={c.primary} />
              <View style={styles.body}>
                <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
                {body ? <Text style={[styles.text, { color: c.inkBody }]}>{body}</Text> : null}
                <Text style={[styles.when, { color: c.inkFaint }]}>{formatRelative(new Date(item.created_at), lang)}</Text>
              </View>
              {bookingId ? <Ionicons name="chevron-forward" size={18} color={c.inkFaint} /> : null}
            </Pressable>
          );
        }}
      />
    </>
  );
}

/** Words for a notification, in the reader's language. */
function describe(n: AppNotification, { t, moneyIn, dateShort }: Translator): { title: string; body: string } {
  if (n.kind === 'BROADCAST') return { title: n.title ?? '', body: n.body ?? '' };

  const d = n.data ?? {};
  const currency = (d.currency as CurrencyCode) ?? 'XOF';
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(d)) if (value != null) params[key] = value;
  if (d.refund != null) params.amount = moneyIn(Number(d.refund), currency);
  if (d.amount != null) params.amount = moneyIn(Number(d.amount), currency);
  if (typeof d.date === 'string') params.date = dateShort(d.date);
  if (params.note == null) params.note = '—';

  return {
    title: t(`notif.${n.kind}.title` as TranslationKey),
    body: t(`notif.${n.kind}.body` as TranslationKey, params),
  };
}

const styles = StyleSheet.create({
  list: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 2 },
  title: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  text: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  when: { fontSize: FontSize.xs, fontFamily: Fonts.body, marginTop: 2 },
});
