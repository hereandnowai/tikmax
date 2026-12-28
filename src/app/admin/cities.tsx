import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { ToggleRow } from '@/components/ui/ToggleRow';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminCities, useAdminCountries, useUpsertCity } from '@/lib/queries';
import type { AdminCity } from '@/types/domain';

interface Form {
  id: number | null;
  name: string;
  region: string;
  rank: string;
  active: boolean;
}

/**
 * The gares routières tikmax sells from and to, per country. Rank orders the
 * traveller's list by how often people actually go there — the capital first,
 * not whatever sorts first alphabetically.
 */
export default function AdminCitiesScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Cities />
    </RoleGuard>
  );
}

function Cities() {
  const { c } = useTheme();
  const { t, lang, country } = useT();
  const { data: countries } = useAdminCountries(true);
  const [code, setCode] = useState(country.code);
  const { data, isLoading } = useAdminCities(code);
  const upsert = useUpsertCity();
  const [form, setForm] = useState<Form | null>(null);

  function open(city?: AdminCity) {
    setForm({
      id: city?.id ?? null,
      name: city?.name ?? '',
      region: city?.region ?? '',
      rank: String(city?.rank ?? 100),
      active: city?.active ?? true,
    });
  }

  async function save() {
    if (!form) return;
    try {
      await upsert.mutateAsync({
        id: form.id,
        countryCode: code,
        name: form.name.trim(),
        region: form.region.trim(),
        rank: Number(form.rank) || 100,
        active: form.active,
      });
      setForm(null);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <View style={[styles.filters, { borderBottomColor: c.rule, backgroundColor: c.surface }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {(countries ?? []).map((ct) => (
            <Chip key={ct.code} label={`${ct.flag} ${ct.code} · ${ct.cities}`} selected={code === ct.code} onPress={() => setCode(ct.code)} />
          ))}
        </ScrollView>
      </View>

      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(x) => String(x.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<EmptyState icon="location-outline" title={t('common.empty')} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => open(item)} accessibilityRole="button">
              <Card style={[styles.card, !item.active && { opacity: 0.6 }]}>
                <Text style={[styles.rank, { color: c.inkFaint }]}>{item.rank}</Text>
                <View style={styles.body}>
                  <Text style={[styles.name, { color: c.ink }]}>{item.name}</Text>
                  <Text style={[styles.meta, { color: c.inkMuted }]}>{item.region}</Text>
                </View>
                {!item.active ? <Pill label={t('op.tripPaused')} /> : null}
              </Card>
            </Pressable>
          )}
        />
      )}

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button title={t('admin.addCity')} icon="add" onPress={() => open()} block />
      </SafeAreaView>

      <Sheet
        visible={!!form}
        title={form?.id ? t('admin.editCity') : t('admin.addCity')}
        onClose={() => setForm(null)}
        footer={<Button title={t('common.save')} onPress={save} loading={upsert.isPending} block />}>
        {form ? (
          <>
            <Field label={t('admin.cityName')} value={form.name} onChangeText={(v) => patch({ name: v })} autoCapitalize="words" />
            <Field label={t('admin.cityRegion')} value={form.region} onChangeText={(v) => patch({ region: v })} autoCapitalize="words" />
            <Field
              label={t('admin.cityRank')}
              value={form.rank}
              onChangeText={(v) => patch({ rank: v.replace(/[^0-9]/g, '') })}
              keyboardType="number-pad"
              maxLength={3}
              mono
            />
            <ToggleRow label={t('admin.cityActive')} value={form.active} onChange={(active) => patch({ active })} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  filters: { borderBottomWidth: StyleSheet.hairlineWidth },
  chips: { gap: Spacing.sm, padding: Spacing.md, paddingHorizontal: Spacing.lg },
  list: { padding: Spacing.lg, gap: Spacing.sm, flexGrow: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginHorizontal: 0, paddingVertical: Spacing.md },
  rank: { width: 28, fontSize: FontSize.sm, fontFamily: Fonts.mono, textAlign: 'right' },
  body: { flex: 1, gap: 2 },
  name: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
