import Link from 'next/link';
import PublicBrandPanel from '@/components/public-brand-panel';

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top_left,_#e6f0ff_0%,_#f6f8fc_42%,_#eef2f8_100%)] px-3 py-5 sm:px-6 sm:py-8 lg:px-10">
      <section className="mx-auto grid w-full max-w-6xl overflow-hidden rounded-[28px] border border-white/90 bg-white shadow-[0_28px_90px_-32px_rgba(27,56,104,0.30)] lg:min-h-[700px] lg:grid-cols-[1.05fr_0.95fr]">
        <PublicBrandPanel />

        <div className="relative flex flex-col justify-between overflow-hidden p-5 sm:p-8 lg:p-11">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-100/70 blur-3xl" />
          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-800 sm:text-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Student portal
            </span>
            <h1 className="mt-5 max-w-lg text-3xl font-black leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem]">
              Ready for your next <span className="text-blue-700">success?</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-7 text-slate-600 sm:text-base">
              Create your student account or sign in to open the tests assigned to you. Your progress and results stay together in one secure place.
            </p>

            <div className="mt-8 space-y-3">
              <Link
                href="/signup"
                className="group flex w-full items-center gap-4 rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 p-4 text-white shadow-xl shadow-blue-200/80 transition duration-200 hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-blue-200 focus:outline-none focus:ring-4 focus:ring-blue-200 sm:p-5"
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25 transition group-hover:bg-white/20" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.5" /><path d="M3 20v-1.4A5.6 5.6 0 0 1 8.6 13h.8a5.6 5.6 0 0 1 5.6 5.6V20M19 8v6m-3-3h6" /></svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.15em] text-blue-100">New student?</span>
                  <span className="mt-0.5 block text-base font-extrabold sm:text-lg">Create your account</span>
                  <span className="mt-0.5 block text-xs text-blue-100">Start with a quick email verification</span>
                </span>
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
              </Link>

              <Link
                href="/login"
                className="group flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-blue-100 sm:p-5"
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 transition group-hover:bg-blue-100" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">Already registered?</span>
                  <span className="mt-0.5 block text-base font-extrabold sm:text-lg">Sign in to your tests</span>
                </span>
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-blue-700" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
              </Link>
            </div>
          </div>

          <div className="relative z-10 mt-8 border-t border-slate-100 pt-5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><span className="block text-xs font-black text-blue-700">01</span><span className="mt-1 block text-[10px] font-medium text-slate-500 sm:text-xs">Verify email</span></div>
              <div><span className="block text-xs font-black text-blue-700">02</span><span className="mt-1 block text-[10px] font-medium text-slate-500 sm:text-xs">Open assigned tests</span></div>
              <div><span className="block text-xs font-black text-blue-700">03</span><span className="mt-1 block text-[10px] font-medium text-slate-500 sm:text-xs">See your results</span></div>
            </div>
            <p className="mt-5 text-center text-[10px] text-slate-400">© 2026 Gracious CBT App · Built for confident learning</p>
          </div>
        </div>
      </section>
    </main>
  );
}
