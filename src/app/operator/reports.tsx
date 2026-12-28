import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ReportView, rangeDates, type RangeKey } from '@/components/portal/ReportView';
import { RoleGuard } from '@/components/portal/RoleGuard';
import { useTheme } from '@/constants/useTheme';
import { useOperatorReport } from '@/lib/queries';
import type { OperatorReportKind } from '@/types/domain';

const KINDS: OperatorReportKind[] = ['bookings', 'statement', 'occupancy'];

/**
 * Sales, the account statement tikmax settles against, and how full each
 * route ran. Occupancy is also offered forward — the next thirty days of
 * departures — because an empty coach next week is the one worth acting on.
 */
export default function OperatorReportsScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Reports />
    </RoleGuard>
  );
}

function Reports() {
  const { c } = useTheme();
  const [kind, setKind] = useState<OperatorReportKind>('bookings');
  const [range, setRange] = useState<RangeKey>('30');
  const { from, to } = rangeDates(range);
  const { data, isLoading, error } = useOperatorReport(kind, from, to);
  const ranges: RangeKey[] = kind === 'occupancy' ? ['7', '30', 'next30'] : ['7', '30', '90'];

  function changeKind(next: OperatorReportKind) {
    const allowed: RangeKey[] = next === 'occupancy' ? ['7', '30', 'next30'] : ['7', '30', '90'];
    if (!allowed.includes(range)) setRange('30');
    setKind(next);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <ReportView
        kinds={KINDS}
        kind={kind}
        onKind={changeKind}
        ranges={ranges}
        range={range}
        onRange={setRange}
        report={data}
        isLoading={isLoading}
        error={error}
        onRowPress={(row) =>
          router.push({ pathname: '/booking/[bookingId]', params: { bookingId: String(row.booking_id) } })
        }
      />
    </View>
  );
}
