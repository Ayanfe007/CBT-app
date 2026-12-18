'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { suffix: '', label: 'Dashboard' },
  { suffix: '/courses', label: 'Courses' },
  { suffix: '/assessments', label: 'Assessments' },
  { suffix: '/questions', label: 'Questions' },
  { suffix: '/students', label: 'Students' },
  { suffix: '/assignments', label: 'Assignments' },
  { suffix: '/results', label: 'Results' },
  { suffix: '/live-monitor', label: 'Live Monitor' },
] as const;

export default function AdminShell({
  basePath,
  children,
}: {
  basePath: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  async function signOut() {
    await fetch('/api/auth/admin/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign(`${basePath}/login`);
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <aside className="flex w-64 shrink-0 flex-col bg-slate-900 text-white">
        <div className="p-6">
          <div className="text-xl font-bold tracking-tight">CBT&nbsp;Admin</div>
          <p className="mt-1 text-xs text-slate-400">Computer-Based Testing</p>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Admin navigation">
          {items.map((item) => {
            const href = `${basePath}${item.suffix}` || basePath;
            const active = item.suffix
              ? pathname === href || pathname.startsWith(`${href}/`)
              : pathname === basePath;
            return (
              <Link
                key={item.suffix}
                href={href}
                className={`block rounded-lg px-3 py-2.5 text-sm ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-800 p-4">
          <button
            type="button"
            onClick={signOut}
            className="w-full rounded-lg px-3 py-2 text-left text-sm text-red-300 transition hover:bg-red-500/10 hover:text-red-200"
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto bg-slate-100 p-6">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
