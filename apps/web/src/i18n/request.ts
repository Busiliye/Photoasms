import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';

export const LOCALES = ['en', 'sw'] as const;
export type Locale = (typeof LOCALES)[number];

/** Locale comes from the "locale" cookie, then the browser's Accept-Language, then English. */
export default getRequestConfig(async () => {
  const c = (await cookies()).get('locale')?.value;
  let locale: Locale = 'en';
  if (c === 'sw' || c === 'en') locale = c;
  else if ((await headers()).get('accept-language')?.toLowerCase().startsWith('sw')) locale = 'sw';
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default, timeZone: 'Africa/Dar_es_Salaam' };
});
