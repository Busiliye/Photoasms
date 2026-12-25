import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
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
  return (
    <html lang={locale}>
      <body className="min-h-screen font-sans antialiased">
        <a href="#main" className="skip-link">{t('skip')}</a>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
