import { Moon, Sun } from 'lucide-react';
import { cookies } from 'next/headers';
import { setTheme } from '@/app/actions/locale';
import { lt } from '@/lib/lt';

/**
 * Light/dark toggle. With no saved choice the page follows the device, so both buttons are rendered
 * and CSS shows the one that switches away from the device setting.
 */
export async function ThemeSwitch({ back = '/' }: { back?: string }) {
  const L = await lt();
  const current = (await cookies()).get('theme')?.value;
  const button = (to: 'dark' | 'light', cls = '') => {
    const label = to === 'dark' ? L('Dark mode', 'Hali ya giza') : L('Light mode', 'Hali ya mwanga');
    return (
      <form action={setTheme} className={cls}>
        <input type="hidden" name="theme" value={to} />
        <input type="hidden" name="back" value={back} />
        <button className="inline-flex items-center rounded-md border border-white/40 p-1.5" aria-label={label} title={label}>
          {to === 'dark' ? <Moon size={14} aria-hidden /> : <Sun size={14} aria-hidden />}
        </button>
      </form>
    );
  };
  if (current === 'dark') return button('light');
  if (current === 'light') return button('dark');
  return <>{button('dark', 'theme-to-dark')}{button('light', 'theme-to-light')}</>;
}
