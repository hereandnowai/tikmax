import { OffersManager } from '@/components/portal/OffersManager';
import { RoleGuard } from '@/components/portal/RoleGuard';
import { Loading } from '@/components/ui/Screen';
import { useOperatorMe } from '@/lib/queries';

/** The company's own promo codes. The discount comes out of its share. */
export default function OperatorOffersScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Offers />
    </RoleGuard>
  );
}

function Offers() {
  const { data: operator, isLoading } = useOperatorMe();
  if (isLoading || !operator) return <Loading />;
  return <OffersManager scope="operator" defaultCurrency={operator.currency ?? 'XOF'} />;
}
