'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export async function setLocale(fd: FormData) {
  const locale = fd.get('locale') === 'sw' ? 'sw' : 'en';
  (await cookies()).set('locale', locale, { path: '/', maxAge: 365 * 24 * 3600, sameSite: 'lax' });
  const back = String(fd.get('back') ?? '/');
  redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/');
}
