import { router } from 'expo-router';

import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { useT } from '@/i18n/useT';
import { useSession } from '@/lib/auth';
import { useProfile } from '@/lib/queries';
import type { UserRole } from '@/types/domain';

/**
 * Keeps a back-office area behind the right role.
 *
 * This is a courtesy, not a control. Every RPC behind these screens checks
 * authority again in the database, and row level security checks it a third
 * time — because a client-side guard only decides what gets drawn, and anyone
 * with a token can skip the drawing. What this buys is a clear message instead
 * of a screen full of failed requests.
 */
export function RoleGuard({ allow, children }: { allow: UserRole[]; children: React.ReactNode }) {
  const { t } = useT();
  const session = useSession();
  const { data: profile, isLoading } = useProfile(session?.user.id);

  if (isLoading || !profile) return <Loading />;

  if (!allow.includes(profile.role)) {
    return (
      <EmptyState icon="lock-closed-outline" title={t('error.forbidden')}>
        <Button title={t('common.back')} variant="outline" onPress={() => router.back()} block />
      </EmptyState>
    );
  }

  return <>{children}</>;
}
