import { OffersManager } from '@/components/portal/OffersManager';
import { RoleGuard } from '@/components/portal/RoleGuard';
import { useT } from '@/i18n/useT';

/** Every promo code on the network; new ones created here are tikmax-funded. */
export default function AdminOffersScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Offers />
    </RoleGuard>
  );
}

function Offers() {
  const { country } = useT();
  return <OffersManager scope="admin" defaultCurrency={country.currency} />;
}
