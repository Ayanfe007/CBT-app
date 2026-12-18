import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function SecretAdminDashboard({
  params,
}: {
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  const basePath = `/${adminSlug}`;
  const links = [
    { label: 'Courses', href: `${basePath}/courses` },
    { label: 'Questions', href: `${basePath}/questions` },
    { label: 'Students', href: `${basePath}/students` },
    { label: 'Assignments', href: `${basePath}/assignments` },
    { label: 'Results', href: `${basePath}/results` },
    { label: 'Live Monitor', href: `${basePath}/live-monitor` },
  ];

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-slate-900">Admin Dashboard</h1>
      <p className="mb-6 text-slate-600">Manage courses, questions, students, assignments, and results.</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {links.map((link) => (
          <Link key={link.href} href={link.href} className="rounded-lg border border-slate-200 bg-white p-4 text-slate-700 transition hover:border-blue-300 hover:bg-slate-50">
            {link.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
