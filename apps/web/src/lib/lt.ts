import { getLocale } from 'next-intl/server';

/** Inline bilingual strings for in-app pages: L('English', 'Kiswahili'). Kiswahili needs native-speaker review. */
export async function lt() {
  const sw = (await getLocale()) === 'sw';
  return (en: string, swText: string) => (sw ? swText : en);
}
