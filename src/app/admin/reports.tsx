import { useState } from 'react';
import { View } from 'react-native';

import { ReportView, rangeDates, type RangeKey } from '@/components/portal/ReportView';
import { RoleGuard } from '@/components/portal/RoleGuard';
import { useTheme } from '@/constants/useTheme';
import { useAdminReport } from '@/lib/queries';
import type { AdminReportKind } from '@/types/domain';

const KINDS: AdminReportKind[] = ['revenue', 'operators', 'cancellations', 'occupancy', 'offers'];

/**
 * Network reports. "Reversements" is the settlement sheet: what each company
 * earned in the period and what tikmax owes it overall, with the wallet to pay
 * it into — the document a weekly payout run is made from.
 */
export default function AdminReportsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Reports />
    </RoleGuard>
  );
}

function Reports() {
  const { c } = useTheme();
  const [kind, setKind] = useState<AdminReportKind>('revenue');
  const [range, setRange] = useState<RangeKey>('30');
  const { from, to } = rangeDates(range);
  const { data, isLoading, error } = useAdminReport(kind, from, to);

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <ReportView
        kinds={KINDS}
        kind={kind}
        onKind={setKind}
        ranges={['7', '30', '90']}
        range={range}
        onRange={setRange}
        report={data}
        isLoading={isLoading}
        error={error}
      />
    </View>
  );
}
