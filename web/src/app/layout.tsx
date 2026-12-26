import type { Metadata } from 'next';
import { Mukta } from 'next/font/google';

import { Providers } from '@/components/providers';

import './globals.css';

// Covers Marathi (Devanagari) and English in one family.
const mukta = Mukta({
  subsets: ['latin', 'devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mukta',
});

export const metadata: Metadata = {
  title: 'Employee Portal',
  description: 'Attendance and training for employees',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mukta.variable} suppressHydrationWarning>
      <body className="theme-transition font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
