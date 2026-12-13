import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6">
      <section className="w-full max-w-md text-center">
        <h1 className="text-3xl font-bold text-slate-900">Computer-Based Testing</h1>
        <p className="mt-4 text-slate-600">
          Create a student account or sign in to access your assigned tests.
        </p>
        <div className="mt-10 space-y-3">
          <Link
            href="/signup"
            className="block w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700"
          >
            Create student account
          </Link>
          <Link
            href="/login"
            className="block w-full rounded-lg border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-100"
          >
            Student sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
