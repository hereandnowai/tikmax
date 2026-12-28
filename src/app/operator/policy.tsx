import { ScrollView, StyleSheet, Text } from 'react-native';

import { RefundPolicyEditor } from '@/components/portal/RefundPolicyEditor';
import { RoleGuard } from '@/components/portal/RoleGuard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/ui/Screen';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useOperatorMe, useSetRefundPolicy } from '@/lib/queries';

/**
 * The company's cancellation terms. A new policy applies to tickets sold from
 * now on; every ticket already sold keeps the terms it was sold under, which
 * the server guarantees by freezing them onto the booking.
 */
export default function PolicyScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Policy />
    </RoleGuard>
  );
}

function Policy() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const { data: operator, isLoading } = useOperatorMe();
  const save = useSetRefundPolicy();

  if (isLoading || !operator) return <Loading />;

  async function submit(tiers: Parameters<typeof save.mutateAsync>[0]) {
    try {
      await save.mutateAsync(tiers);
      showAlert(t('op.policySaved'), '');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Banner
        tone="info"
        title={operator.refund_tiers ? t('op.policyCustom') : t('op.policyDefault')}
        message={t('op.policyIntro')}
      />
      <Text style={[styles.note, { color: c.inkMuted }]}>{t('policy.note')}</Text>
      {/* Keyed on the saved policy so a reset re-seeds the rows. */}
      <RefundPolicyEditor
        key={JSON.stringify(operator.effective_refund_tiers)}
        initial={operator.effective_refund_tiers}
        onSave={submit}
        saving={save.isPending}
        secondaryAction={
          operator.refund_tiers ? (
            <Button title={t('op.useDefault')} variant="outline" onPress={() => submit(null)} block />
          ) : null
        }
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  note: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
});
