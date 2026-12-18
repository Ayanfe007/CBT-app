'use client';

import Image from 'next/image';
import Link from 'next/link';

const commonsFileUrl = 'https://commons.wikimedia.org/wiki/File:Federal_University_of_Agriculture_Abeokuta_gate,_Abeokuta.jpg';
const ccBySaUrl = 'https://creativecommons.org/licenses/by-sa/4.0/';

export default function PublicBrandPanel() {
  return (
    <aside className="relative isolate flex h-full flex-col overflow-hidden bg-gradient-to-br from-[#f3f8ff] via-white to-[#e7f1ff] p-5 sm:p-8 lg:p-10">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-blue-200/40 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-indigo-200/30 blur-3xl" />

      <Link href="/" className="relative z-10 flex w-fit items-center gap-3 rounded-xl focus:outline-none focus:ring-4 focus:ring-blue-200">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-700 text-2xl font-black text-white shadow-lg shadow-blue-200" aria-hidden="true">G</span>
        <span className="flex flex-col">
          <span className="text-lg font-extrabold leading-tight tracking-tight text-slate-900">Gracious CBT App</span>
          <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Computer-Based Testing</span>
        </span>
      </Link>

      <div className="relative z-10 mt-7 sm:mt-9">
        <span className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-800 shadow-sm sm:text-xs">
          <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-sm shadow-emerald-200" />
          Student examination portal
        </span>
        <h2 className="mt-4 text-3xl font-black leading-[1.05] tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem]">
          Smart Exams.<br />
          <span className="bg-gradient-to-r from-blue-700 to-indigo-600 bg-clip-text text-transparent">Better Future.</span>
        </h2>
        <p className="mt-3 max-w-md text-sm leading-6 text-slate-600 sm:text-base">
          A secure, reliable and easy-to-use online examination platform for students and schools.
        </p>
      </div>

      <figure className="relative z-10 mt-6 sm:mt-7">
        <div className="relative h-44 overflow-hidden rounded-[22px] border border-white/90 bg-slate-200 shadow-xl shadow-blue-900/10 sm:h-52 lg:h-60">
          <Image
            src="/images/funaab-gate.jpg"
            alt="The ceremonial gate of the Federal University of Agriculture, Abeokuta (FUNAAB)."
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 48vw"
            className="object-cover object-[50%_64%]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-900/15 to-slate-900/0" />
          <span className="absolute right-3 top-3 rounded-full border border-white/50 bg-white/90 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-blue-900 shadow-sm sm:right-4 sm:top-4 sm:text-xs">
            Abeokuta · Ogun State
          </span>
          <div className="absolute bottom-4 left-4 right-4 text-white sm:bottom-5 sm:left-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-100 sm:text-xs">FUNAAB ceremonial gate</p>
            <p className="mt-1 text-base font-bold tracking-tight sm:text-lg">Your next achievement starts here.</p>
          </div>
        </div>
        <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[9px] text-slate-500 sm:text-[10px]">
          <span>Gate photo by <a href={commonsFileUrl} target="_blank" rel="noreferrer" className="font-semibold text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-blue-700">Kaizenify / Wikimedia Commons</a></span>
          <a href={ccBySaUrl} target="_blank" rel="noreferrer" className="font-semibold underline decoration-slate-300 underline-offset-2 hover:text-blue-700">CC BY-SA 4.0</a>
        </figcaption>
      </figure>

      <div className="relative z-10 mt-5 grid grid-cols-3 gap-2 border-t border-blue-100/80 pt-4 text-center">
        <div className="rounded-xl bg-white/70 px-2 py-2.5 shadow-sm shadow-blue-100/70">
          <span className="mx-auto grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-700" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3 5 6v5c0 4.5 2.9 7.6 7 10 4.1-2.4 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
          </span>
          <span className="mt-1 block text-[9px] font-semibold text-slate-600 sm:text-[10px]">Secure access</span>
        </div>
        <div className="rounded-xl bg-white/70 px-2 py-2.5 shadow-sm shadow-blue-100/70">
          <span className="mx-auto grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-700" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4m8-4v4M8 11h8m-8 4h5" /></svg>
          </span>
          <span className="mt-1 block text-[9px] font-semibold text-slate-600 sm:text-[10px]">Timed tests</span>
        </div>
        <div className="rounded-xl bg-white/70 px-2 py-2.5 shadow-sm shadow-blue-100/70">
          <span className="mx-auto grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-700" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 19V5m0 14h17" /><path d="m7 15 4-4 3 2 6-7" /></svg>
          </span>
          <span className="mt-1 block text-[9px] font-semibold text-slate-600 sm:text-[10px]">Clear results</span>
        </div>
      </div>
    </aside>
  );
}
