import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { matchesConfiguredAdminSlug } from '@/lib/admin/slug';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
};

export default async function SecretAdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  if (!matchesConfiguredAdminSlug(adminSlug)) notFound();
  return children;
}
