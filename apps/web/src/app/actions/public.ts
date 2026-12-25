'use server';
import { redirect } from 'next/navigation';
import { messaging, support } from '@photoasms/services';
import { currentPrincipal, errorMessage, getCtx, rateLimit, requestMeta, str, withParam } from '@/lib/server';

export async function supportAction(fd: FormData) {
  const meta = await requestMeta();
  let target = '/support?ok=' + encodeURIComponent('Thank you. We received your message and will reply soon.');
  try {
    if (str(fd, 'website')) throw new Error('spam'); // honeypot field, hidden from people
    if (!(await rateLimit(`ticket:${meta.ip}`, 5, 3600))) throw Object.assign(new Error('Too many messages. Try again later.'), { name: 'AppError' });
    await support.createTicket(getCtx(), await currentPrincipal(), { name: str(fd, 'name'), contact: str(fd, 'contact'), subject: str(fd, 'subject'), body: str(fd, 'body') });
  } catch (e) {
    target = withParam('/support', 'err', (e as Error).message === 'spam' ? 'Could not send' : errorMessage(e));
  }
  redirect(target);
}

export async function optOutAction(fd: FormData) {
  const code = str(fd, 'code');
  const meta = await requestMeta();
  let ok = false;
  try {
    if (await rateLimit(`optout:${meta.ip}`, 30, 3600)) {
      await messaging.confirmOptOutLink(getCtx(), code);
      ok = true;
    }
  } catch {
    ok = false;
  }
  redirect(`/o/${encodeURIComponent(code)}?${ok ? 'done=1' : 'bad=1'}`);
}
