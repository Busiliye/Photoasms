import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { lt } from '@/lib/lt';
import './globals.css';

const appUrl = process.env.APP_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: 'PHOTOASMS — Bulk SMS in Tanzania', template: '%s · PHOTOASMS' },
  description: 'Send bulk SMS to Vodacom, Airtel, Yas, Halotel and TTCL customers. Pay in TZS or USD with mobile money or bank transfer.',
  icons: { icon: '/favicon.png', apple: '/apple-touch-icon.png' },
  manifest: '/manifest.webmanifest',
  openGraph: { type: 'website', siteName: 'PHOTOASMS', images: ['/og.png'] },
};

export const viewport: Viewport = { themeColor: '#01326A', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations('nav');
  const theme = (await cookies()).get('theme')?.value;
  const L = await lt();
  // A server running in production mode with the mock SMS provider is a test server: say so on every page.
  const testServer = process.env.NODE_ENV === 'production' && (process.env.SMS_PROVIDER ?? 'mock') === 'mock';
  return (
    <html lang={locale} className={theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : undefined}>
      <body className="min-h-screen font-sans antialiased">
        <a href="#main" className="skip-link">{t('skip')}</a>
        {testServer && <div role="note" className="bg-amber-100 px-4 py-1.5 text-center text-sm font-medium text-amber-950">{L('Test server: no real SMS are sent and no real money is taken.', 'Seva ya majaribio: hakuna SMS halisi zinazotumwa na hakuna pesa halisi inayochukuliwa.')}</div>}
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
