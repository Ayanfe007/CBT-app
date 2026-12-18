'use client';

import Image from 'next/image';
import Link from 'next/link';

const commonsFileUrl = 'https://commons.wikimedia.org/wiki/File:Federal_University_of_Agriculture_Abeokuta_gate,_Abeokuta.jpg';
const ccBySaUrl = 'https://creativecommons.org/licenses/by-sa/4.0/';

export default function PublicBrandPanel() {
  return (
    <aside className="relative isolate flex min-h-[600px] flex-col overflow-hidden bg-slate-950 p-5 text-white sm:min-h-[660px] sm:p-8 lg:min-h-[740px] lg:p-10">
      <Image
        src="/images/funaab-gate.jpg"
        alt=""
        fill
        priority
        sizes="(max-width: 1024px) 100vw, 48vw"
        className="object-cover object-[50%_58%]"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-blue-950/45 to-slate-950/85" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-blue-950/40 via-transparent to-indigo-950/25" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-blue-400/20 blur-3xl" />

      <div className="relative z-10 flex h-full flex-1 flex-col">
        <Link href="/" className="flex w-fit items-center gap-3 rounded-xl focus:outline-none focus:ring-4 focus:ring-white/30">
          <span className="grid h-12 w-12 place-items-center rounded-2xl border border-white/25 bg-white/15 text-2xl font-black text-white shadow-lg backdrop-blur-md" aria-hidden="true">G</span>
          <span className="flex flex-col">
            <span className="text-lg font-extrabold leading-tight tracking-tight text-white">Gracious CBT App</span>
            <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-100">Computer-Based Testing</span>
          </span>
        </Link>

        <div className="mt-8 sm:mt-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white shadow-sm backdrop-blur-md sm:text-xs">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-sm shadow-emerald-200" />
            Student examination portal
          </span>
          <h2 className="mt-5 text-3xl font-black leading-[1.05] tracking-tight text-white sm:text-4xl lg:text-[2.75rem]">
            Smart Exams.<br />
            <span className="text-blue-200">Better Future.</span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-white/90 sm:text-base">
            A secure, reliable and easy-to-use online examination platform for students and schools.
          </p>
        </div>

        <div className="mt-auto pt-10">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/20 bg-slate-950/30 px-2 py-3 text-center shadow-lg backdrop-blur-md">
              <span className="mx-auto grid h-8 w-8 place-items-center rounded-lg bg-white/15 text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3 5 6v5c0 4.5 2.9 7.6 7 10 4.1-2.4 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
              </span>
              <span className="mt-1.5 block text-[9px] font-semibold text-white/90 sm:text-[10px]">Secure access</span>
            </div>
            <div className="rounded-xl border border-white/20 bg-slate-950/30 px-2 py-3 text-center shadow-lg backdrop-blur-md">
              <span className="mx-auto grid h-8 w-8 place-items-center rounded-lg bg-white/15 text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4m8-4v4M8 11h8m-8 4h5" /></svg>
              </span>
              <span className="mt-1.5 block text-[9px] font-semibold text-white/90 sm:text-[10px]">Timed tests</span>
            </div>
            <div className="rounded-xl border border-white/20 bg-slate-950/30 px-2 py-3 text-center shadow-lg backdrop-blur-md">
              <span className="mx-auto grid h-8 w-8 place-items-center rounded-lg bg-white/15 text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 19V5m0 14h17" /><path d="m7 15 4-4 3 2 6-7" /></svg>
              </span>
              <span className="mt-1.5 block text-[9px] font-semibold text-white/90 sm:text-[10px]">Clear results</span>
            </div>
          </div>

          <p className="mt-4 text-[9px] leading-4 text-white/75 sm:text-[10px]">
            FUNAAB ceremonial gate photo by <a href={commonsFileUrl} target="_blank" rel="noreferrer" className="font-semibold text-white underline decoration-white/50 underline-offset-2 hover:text-blue-100">Kaizenify / Wikimedia Commons</a> · <a href={ccBySaUrl} target="_blank" rel="noreferrer" className="font-semibold text-white underline decoration-white/50 underline-offset-2 hover:text-blue-100">CC BY-SA 4.0</a>
          </p>
        </div>
      </div>
    </aside>
  );
}
