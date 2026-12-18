import './globals.css';
import type { Metadata } from 'next';
import SWRegistration from '@/components/sw-registration';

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
      <body className="antialiased">
        <SWRegistration />
        {children}
      </body>
    </html>
  );
}
