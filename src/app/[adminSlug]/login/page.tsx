import { redirect } from 'next/navigation';
import AdminLoginForm from '@/components/admin/AdminLoginForm';
import { getVerifiedProfileSession } from '@/lib/auth/verify';

export const dynamic = 'force-dynamic';

export default async function SecretAdminLoginPage({
  params,
}: {
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  if (await getVerifiedProfileSession('admin')) redirect(`/${adminSlug}`);
  return <AdminLoginForm basePath={`/${adminSlug}`} />;
}
