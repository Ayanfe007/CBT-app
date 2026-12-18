'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';
import PublicBrandPanel from './public-brand-panel';

const colcompsSourceUrl = 'https://funaab.edu.ng/funaab-completes-new-colcomps-building-awaits-commissioning/';

type PublicAuthLayoutProps = {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
};

export default function PublicAuthLayout({
  eyebrow,
  title,
  description,
  children,
  footer,
}: PublicAuthLayoutProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top_left,_#e6f0ff_0%,_#f6f8fc_42%,_#eef2f8_100%)] px-3 py-5 sm:px-6 sm:py-8 lg:px-10">
      <section className="mx-auto grid w-full max-w-6xl overflow-hidden rounded-[28px] border border-white/90 bg-white shadow-[0_28px_90px_-32px_rgba(27,56,104,0.30)] lg:min-h-[740px] lg:grid-cols-[1.05fr_0.95fr]">
        <PublicBrandPanel />
        <div className="relative isolate flex flex-col overflow-hidden bg-slate-100 p-5 sm:p-8 lg:p-10">
          <Image
            src="/images/funaab-colcomps-building.jpg"
            alt=""
            fill
            sizes="(max-width: 1024px) 100vw, 48vw"
            className="object-cover object-[30%_50%]"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-white/55 backdrop-blur-[1px]" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-blue-50/35" />

          <div className="relative z-10 flex flex-1 flex-col">
            <div className="mb-6">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.17em] text-blue-700">{eyebrow}</p>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
            </div>
            <div className="flex-1">{children}</div>
            {footer && <div className="mt-6 border-t border-slate-200/80 pt-5">{footer}</div>}
            <p className="mt-3 text-center text-[9px] text-slate-500/90">
              Building photo via <a href={colcompsSourceUrl} target="_blank" rel="noreferrer" className="font-semibold underline decoration-slate-400 underline-offset-2 hover:text-blue-700">FUNAAB</a>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
