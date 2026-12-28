import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { SectionLabel } from '@/components/ui/Screen';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminCountries, useBroadcasts, useSendBroadcast } from '@/lib/queries';
import type { UserRole } from '@/types/domain';

/**
 * One message into many inboxes: a strike at the gare routière, a border
 * closure, a new route. Written in whatever language the audience reads —
 * unlike system notifications, a broadcast is sent as literal text.
 */
export default function AdminBroadcastScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Broadcast />
    </RoleGuard>
  );
}

function Broadcast() {
  const { c } = useTheme();
  const { t, tn, lang } = useT();
  const { data: countries } = useAdminCountries(true);
  const { data: history } = useBroadcasts(true);
  const send = useSendBroadcast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [role, setRole] = useState<UserRole | null>('PASSENGER');
  const [country, setCountry] = useState<string | null>(null);

  function confirmSend() {
    showAlert(t('admin.broadcast'), t('admin.broadcastConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('admin.broadcastSend'),
        onPress: () =>
          send.mutateAsync({ title: title.trim(), body: body.trim(), role, countryCode: country }).then(
            (count) => {
              setTitle('');
              setBody('');
              showAlert(tn('admin.broadcastSent', count), '');
            },
            (e) => showAlert(t('error.title'), errorMessage(e, lang)),
          ),
      },
    ]);
  }

  const roles: (UserRole | null)[] = [null, 'PASSENGER', 'OPERATOR', 'ADMIN'];
  const valid = title.trim().length >= 2 && body.trim().length >= 2;

  return (
    <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Card style={styles.card}>
        <Field label={t('admin.broadcastTitle')} value={title} onChangeText={setTitle} maxLength={80} />
        <Field label={t('admin.broadcastBody')} value={body} onChangeText={setBody} maxLength={500} multiline />
        <Text style={[styles.label, { color: c.inkMuted }]}>{t('admin.broadcastAudience')}</Text>
        <View style={styles.chips}>
          {roles.map((r) => (
            <Chip
              key={r ?? 'all'}
              label={r ? t(`role.${r.toLowerCase()}` as 'role.passenger') : t('common.all')}
              selected={role === r}
              onPress={() => setRole(r)}
            />
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Chip label={t('admin.broadcastAllCountries')} selected={country === null} onPress={() => setCountry(null)} />
          {(countries ?? [])
            .filter((ct) => ct.active)
            .map((ct) => (
              <Chip key={ct.code} label={`${ct.flag} ${ct.code}`} selected={country === ct.code} onPress={() => setCountry(ct.code)} />
            ))}
        </ScrollView>
        <Button title={t('admin.broadcastSend')} icon="send" onPress={confirmSend} disabled={!valid} loading={send.isPending} block />
      </Card>

      {history?.length ? <SectionLabel>{t('admin.broadcastHistory')}</SectionLabel> : null}
      {(history ?? []).map((b) => (
        <Card key={b.id} style={styles.card}>
          <Text style={[styles.title, { color: c.ink }]}>{b.title}</Text>
          <Text style={[styles.text, { color: c.inkBody }]}>{b.body}</Text>
          <Text style={[styles.meta, { color: c.inkFaint }]}>
            {tn('admin.broadcastSent', b.recipients)} · {b.audience.role ?? t('common.all')} · {b.audience.country_code ?? t('admin.broadcastAllCountries')} ·{' '}
            {formatRelative(new Date(b.created_at), lang)}
          </Text>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chipRow: { gap: Spacing.sm },
  title: { fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  text: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  meta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
