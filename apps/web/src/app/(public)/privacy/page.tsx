import { getLocale } from 'next-intl/server';
import { LegalPage } from '@/components/LegalPage';
import { PRIVACY } from '@/content/legal';

export const metadata = { title: 'Privacy Policy' };
export default async function Privacy() {
  return <LegalPage doc={PRIVACY[(await getLocale()) === 'sw' ? 'sw' : 'en']} />;
}
