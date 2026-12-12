import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { SoundProvider } from '@/components/ui/SoundProvider';
import { LocaleProvider } from '@/lib/i18n/LocaleProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'CyberScout — 2D Kids Cybersecurity Adventure',
  description: 'Kid-friendly multiplayer 2D cybersecurity learning game.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  // Reading x-nonce in a dynamic server layout enables Next.js 15 to attach the
  // per-request CSP nonce automatically to framework hydration scripts.
  const requestHeaders = await headers();
  const nonce = requestHeaders.get('x-nonce') ?? undefined;

  return (
    <html lang="vi" data-csp-nonce={nonce ? 'active' : 'none'}>
      <body className="min-h-screen antialiased">
        <LocaleProvider>
          <SoundProvider>{children}</SoundProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
