import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { ToggleRow } from '@/components/ui/ToggleRow';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { isIsoDate, todayIso } from '@/lib/dates';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useCrew, useUpsertCrew } from '@/lib/queries';
import type { CrewMember, CrewRole } from '@/types/domain';

interface Form {
  id: number | null;
  fullName: string;
  phone: string;
  role: CrewRole;
  licenceNumber: string;
  licenceExpiresOn: string;
  active: boolean;
}

const ROLES: CrewRole[] = ['DRIVER', 'CO_DRIVER', 'CONDUCTOR'];

/**
 * The people who drive and staff the coaches. Not app accounts — a driver
 * needs a name and a valid licence on the manifest, not a password.
 */
export default function CrewScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Crew />
    </RoleGuard>
  );
}

function Crew() {
  const { c } = useTheme();
  const { t, lang, dateShort } = useT();
  const { data, isLoading, refetch, isRefetching } = useCrew(true);
  const upsert = useUpsertCrew();
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const today = todayIso();

  function open(member?: CrewMember) {
    setErrors({});
    setForm({
      id: member?.id ?? null,
      fullName: member?.full_name ?? '',
      phone: member?.phone ?? '',
      role: member?.role ?? 'DRIVER',
      licenceNumber: member?.licence_number ?? '',
      licenceExpiresOn: member?.licence_expires_on ?? '',
      active: member?.active ?? true,
    });
  }

  async function save() {
    if (!form) return;
    const next: typeof errors = {};
    const driving = form.role !== 'CONDUCTOR';
    if (form.fullName.trim().length < 2) next.fullName = t('error.crewNameRequired');
    if (driving && !form.licenceNumber.trim()) next.licenceNumber = t('error.licenceRequired');
    if ((driving || form.licenceExpiresOn) && !isIsoDate(form.licenceExpiresOn)) {
      next.licenceExpiresOn = t('error.licenceRequired');
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      await upsert.mutateAsync({
        id: form.id,
        fullName: form.fullName.trim(),
        phone: form.phone,
        role: form.role,
        licenceNumber: form.licenceNumber.trim(),
        licenceExpiresOn: form.licenceExpiresOn || null,
        active: form.active,
      });
      setForm(null);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  if (isLoading) return <Loading />;
  const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <FlatList
        data={data ?? []}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={styles.list}
        refreshing={isRefetching}
        onRefresh={refetch}
        ListEmptyComponent={<EmptyState icon="people-outline" title={t('op.crewEmpty')} message={t('op.crewEmptyBody')} />}
        renderItem={({ item }) => {
          const expired = !!item.licence_expires_on && item.licence_expires_on < today;
          return (
            <Pressable onPress={() => open(item)} accessibilityRole="button">
              <Card style={[styles.card, !item.active && { opacity: 0.6 }]}>
                <View style={styles.head}>
                  <Ionicons name={item.role === 'CONDUCTOR' ? 'person-outline' : 'car-outline'} size={20} color={c.primary} />
                  <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
                    {item.full_name}
                  </Text>
                  <Pill label={t(`crew.role.${item.role}` as 'crew.role.DRIVER')} tone="primary" />
                </View>
                {item.phone ? <Text style={[styles.meta, { color: c.inkMuted }]}>{item.phone}</Text> : null}
                {item.licence_expires_on ? (
                  <Text style={[styles.meta, { color: expired ? c.critical : c.inkMuted }]}>
                    {expired ? t('op.licenceExpired') : t('op.licenceUntil', { date: dateShort(item.licence_expires_on) })}
                    {item.licence_number ? ` · ${item.licence_number}` : ''}
                  </Text>
                ) : null}
                {item.next_departure ? (
                  <Text style={[styles.meta, { color: c.inkFaint }]}>
                    {t('op.nextDeparture', {
                      date: `${dateShort(item.next_departure.date)} ${hhmm(item.next_departure.departure_time)}`,
                      route: item.next_departure.route,
                    })}
                  </Text>
                ) : null}
                {!item.active ? <Pill label={t('op.crewInactive')} /> : null}
              </Card>
            </Pressable>
          );
        }}
      />

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button title={t('op.addCrew')} icon="person-add-outline" onPress={() => open()} block />
      </SafeAreaView>

      <Sheet
        visible={!!form}
        title={form?.id ? t('op.editCrew') : t('op.addCrew')}
        onClose={() => setForm(null)}
        footer={<Button title={t('common.save')} onPress={save} loading={upsert.isPending} block />}>
        {form ? (
          <>
            <Field
              label={t('op.crewName')}
              value={form.fullName}
              onChangeText={(v) => patch({ fullName: v })}
              autoCapitalize="words"
              error={errors.fullName}
            />
            <Field
              label={t('op.crewPhone')}
              value={form.phone}
              onChangeText={(v) => patch({ phone: v.replace(/[^0-9]/g, '') })}
              keyboardType="phone-pad"
              maxLength={12}
              mono
            />
            <Segmented
              options={ROLES.map((role) => ({ key: role, label: t(`crew.role.${role}` as 'crew.role.DRIVER') }))}
              value={form.role}
              onChange={(role) => patch({ role })}
            />
            <Field
              label={t('op.licenceNumber')}
              value={form.licenceNumber}
              onChangeText={(v) => patch({ licenceNumber: v })}
              autoCapitalize="characters"
              mono
              error={errors.licenceNumber}
            />
            <Field
              label={t('op.licenceExpiry')}
              value={form.licenceExpiresOn}
              onChangeText={(v) => patch({ licenceExpiresOn: v.replace(/[^0-9-]/g, '') })}
              placeholder="2027-06-30"
              maxLength={10}
              mono
              error={errors.licenceExpiresOn}
            />
            <ToggleRow label={t('op.crewActive')} value={form.active} onChange={(active) => patch({ active })} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
