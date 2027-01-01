import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import SiteBanner from '@/components/site/SiteBanner';

const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'] });

export const metadata: Metadata = {
  title: 'DataNexaPro – Invest Today, Prosper Tomorrow',
  description: 'Your trusted investment platform.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <AuthProvider><SiteBanner />{children}</AuthProvider>
      </body>
    </html>
  );
}
