import { getLocale } from 'next-intl/server';

/** Inline bilingual strings for in-app pages: L('English', 'Kiswahili'). Kiswahili needs native-speaker review. */
export async function lt() {
  const sw = (await getLocale()) === 'sw';
  return (en: string, swText: string) => (sw ? swText : en);
}

/** Status/enum values in the current language (see sw-dictionary.ts). */
export async function ls() {
  const sw = (await getLocale()) === 'sw';
  const { swStatus } = await import('@/lib/sw-dictionary');
  return (v: string) => (sw ? swStatus(v) : v.replaceAll('_', ' '));
}

/** Text produced by shared code (services), translated through the dictionary when the locale is Kiswahili. */
export async function lx() {
  const sw = (await getLocale()) === 'sw';
  const { swText } = await import('@/lib/sw-dictionary');
  return (en: string) => (sw ? swText(en) : en);
}
