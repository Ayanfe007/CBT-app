'use client';

import type { ReactNode } from 'react';
import PublicBrandPanel from './public-brand-panel';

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
        <div className="flex flex-col p-5 sm:p-8 lg:p-10">
          <div className="mb-6">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.17em] text-blue-700">{eyebrow}</p>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
          </div>
          <div className="flex-1">{children}</div>
          {footer && <div className="mt-6 border-t border-slate-100 pt-5">{footer}</div>}
        </div>
      </section>
    </main>
  );
}
