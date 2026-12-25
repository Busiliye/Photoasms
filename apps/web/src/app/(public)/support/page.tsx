import { getTranslations } from 'next-intl/server';
import { supportAction } from '@/app/actions/public';
import { Button, Field, Notice, TextArea } from '@/components/ui';

export const metadata = { title: 'Support' };

export default async function Support({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const t = await getTranslations('nav');
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="mb-4 text-2xl font-bold text-navy">{t('support')}</h1>
      <Notice sp={await searchParams} />
      <form action={supportAction} className="space-y-3 rounded-xl border border-line bg-white p-5">
        <Field label="Name / Jina" name="name" required autoComplete="name" />
        <Field label="Phone or email / Simu au barua pepe" name="contact" required />
        <Field label="Subject / Mada" name="subject" required />
        <TextArea label="Message / Ujumbe" name="body" rows={5} required />
        <div aria-hidden className="hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <Button>Send / Tuma</Button>
      </form>
    </div>
  );
}
