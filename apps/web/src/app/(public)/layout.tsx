import Image from 'next/image';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { LocaleSwitch } from '@/components/LocaleSwitch';
import { ThemeSwitch } from '@/components/ThemeSwitch';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-navy text-white">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3" aria-label={t('nav.main')}>
          <Link href="/" className="flex items-center" aria-label={t('nav.home')}>
            <Image src="/brand/PHOTOASMS_logo_horizontal_transparent_dark-bg.png" alt="PHOTOASMS" width={160} height={39} priority />
          </Link>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link href="/pricing" className="hover:underline">{t('nav.pricing')}</Link>
            <Link href="/help" className="hover:underline">{t('nav.help')}</Link>
            <Link href="/login" className="hover:underline">{t('nav.login')}</Link>
            <Link href="/signup" className="rounded-lg bg-cta px-3 py-1.5 font-semibold hover:bg-cta-hover">{t('nav.signup')}</Link>
            <LocaleSwitch />
            <ThemeSwitch />
          </div>
        </nav>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-4 py-6 text-sm text-muted">
          <span>© {new Date().getFullYear()} {t('footer.company')}. {t('footer.rights')}</span>
          <span className="flex gap-4">
            <Link href="/terms">{t('footer.terms')}</Link>
            <Link href="/privacy">{t('footer.privacy')}</Link>
            <Link href="/support">{t('nav.support')}</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
