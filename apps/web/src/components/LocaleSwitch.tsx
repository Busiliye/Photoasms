import { getLocale } from 'next-intl/server';
import { setLocale } from '@/app/actions/locale';

export async function LocaleSwitch({ back = '/' }: { back?: string }) {
  const locale = await getLocale();
  const other = locale === 'sw' ? 'en' : 'sw';
  return (
    <form action={setLocale}>
      <input type="hidden" name="locale" value={other} />
      <input type="hidden" name="back" value={back} />
      <button className="rounded-md border border-white/40 px-2 py-1 text-xs font-semibold" aria-label={other === 'sw' ? 'Badilisha lugha kuwa Kiswahili' : 'Switch language to English'}>
        {other === 'sw' ? 'Kiswahili' : 'English'}
      </button>
    </form>
  );
}
