import './globals.css';
import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import SWRegistration from '@/components/sw-registration';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Gracious CBT App — Smart Exams. Better Future.',
  description: 'A secure, reliable online examination platform for students and schools.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${manrope.variable} antialiased`}>
        <SWRegistration />
        {children}
      </body>
    </html>
  );
}
