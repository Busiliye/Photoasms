import { getLocale } from 'next-intl/server';
import { LegalPage } from '@/components/LegalPage';
import { TERMS } from '@/content/legal';

export const metadata = { title: 'Terms of Service' };
export default async function Terms() {
  return <LegalPage doc={TERMS[(await getLocale()) === 'sw' ? 'sw' : 'en']} />;
}
