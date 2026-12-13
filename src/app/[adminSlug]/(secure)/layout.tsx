import { redirect } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import { getVerifiedProfileSession } from '@/lib/auth/verify';

export const dynamic = 'force-dynamic';

export default async function ProtectedAdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  const session = await getVerifiedProfileSession('admin');
  if (!session) redirect(`/${adminSlug}/login`);

  return <AdminShell basePath={`/${adminSlug}`}>{children}</AdminShell>;
}
