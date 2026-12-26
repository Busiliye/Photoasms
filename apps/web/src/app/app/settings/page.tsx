import { lt, ls } from '@/lib/lt';
import Link from 'next/link';
import { auth, support } from '@photoasms/services';
import { privacyAction, profileAction, securityAction, teamAction } from '@/app/app/actions';
import { Button, Card, Field, LinkButton, Notice, PageTitle, Select, Table, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Settings' };

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
  const L = await lt();
  const S = await ls();
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const tab = sp.tab ?? 'profile';
  const [account, user, members, sessions, requests] = await Promise.all([
    ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! } }),
    ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } }),
    auth.listMembers(ctx, p),
    auth.listSessions(ctx, p.userId!),
    support.listDataRequests(ctx, p),
  ]);
  const owner = p.role === 'owner';
  const tabs: [string, string][] = [['profile', L('Business profile', 'Wasifu wa biashara')], ['team', L('Team', 'Timu')], ['security', L('Security', 'Usalama')], ['privacy', L('Privacy & data', 'Faragha na taarifa')]];
  return (
    <>
      <PageTitle>{L('Settings', 'Mipangilio')}</PageTitle>
      <Notice sp={sp} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label={L('Settings sections', 'Sehemu za mipangilio')}>
        {tabs.map(([k, l]) => <Link key={k} href={`/app/settings?tab=${k}`} aria-current={tab === k ? 'page' : undefined} className={`rounded-full px-3 py-1 text-sm font-medium ${tab === k ? 'bg-navy text-white' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}
      </nav>

      {tab === 'profile' && (
        <Card title={L('Business profile', 'Wasifu wa biashara')}>
          <form action={profileAction} className="grid max-w-2xl gap-3 sm:grid-cols-2">
            <Field label={L('Business name', 'Jina la biashara')} name="name" defaultValue={account.name} required />
            <Select label={L('Type', 'Aina')} name="type" defaultValue={account.type} options={['business', 'ngo', 'school', 'church', 'government', 'individual']} />
            <Field label="TIN" name="tin" defaultValue={account.tin ?? ''} />
            <Field label={L('Registration number', 'Namba ya usajili')} name="regNo" defaultValue={account.regNo ?? ''} />
            <Select label={L('Language for notifications', 'Lugha ya taarifa')} name="locale" defaultValue={account.locale} options={[['en', 'English'], ['sw', 'Kiswahili']]} />
            <div className="text-sm"><span className="mb-1 block font-medium">{L('Wallet currency', 'Sarafu ya pochi')}</span>{account.walletCurrency} (fixed)</div>
            <div className="sm:col-span-2"><Button>{L('Save profile', 'Hifadhi wasifu')}</Button></div>
          </form>
        </Card>
      )}

      {tab === 'team' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Members', 'Wanatimu')}>
            <Table head={[L('Name', 'Jina'), L('Login', 'Kuingia'), L('Role', 'Jukumu'), '']} rows={members.map((m) => [m.user.name ?? '—', m.user.phoneE164 ?? m.user.email ?? '', S(m.role), owner && m.userId !== p.userId ? <form key="r" action={teamAction}><input type="hidden" name="op" value="remove" /><input type="hidden" name="userId" value={m.userId} /><button className="text-sm text-bad underline">{L('Remove', 'Ondoa')}</button></form> : ''])} />
            <p className="mt-3 text-xs text-muted">{L('Owner: everything, including billing, API keys and team. Manager: send, contacts, templates and reports. Agent: send and contacts, and sees only their own messages.', 'Mmiliki: kila kitu, ikiwemo malipo, funguo za API na timu. Meneja: kutuma, anwani, violezo na ripoti. Wakala: kutuma na anwani, na huona jumbe zake tu.')}</p>
          </Card>
          {owner && (
            <Card title={L('Invite a member', 'Alika mwanatimu')}>
              <form action={teamAction} className="space-y-3">
                <input type="hidden" name="op" value="invite" />
                <Field label={L('Name', 'Jina')} name="name" />
                <Field label={L('Phone number or email', 'Namba ya simu au barua pepe')} name="identifier" required />
                <Select label={L('Role', 'Jukumu')} name="role" options={[['manager', 'Manager'], ['agent', 'Agent']]} />
                <Button>{L('Send invitation', 'Tuma mwaliko')}</Button>
              </form>
            </Card>
          )}
        </div>
      )}

      {tab === 'security' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Password', 'Nenosiri')}>
            <form action={securityAction} className="space-y-3">
              <input type="hidden" name="op" value="password" />
              <Field label={L('Current password', 'Nenosiri la sasa')} name="current" type="password" required autoComplete="current-password" />
              <Field label={L('New password', 'Nenosiri jipya')} name="next" type="password" required autoComplete="new-password" hint={L('At least 10 characters with a letter and a number.', 'Angalau herufi 10 zenye herufi na namba.')} />
              <Button>{L('Change password', 'Badilisha nenosiri')}</Button>
            </form>
          </Card>
          <Card title={L('Two-factor authentication', 'Uthibitisho wa hatua mbili')}>
            {user.totpEnabledAt ? (
              <form action={securityAction} className="space-y-3">
                <p className="text-sm text-ok">On since {when(user.totpEnabledAt)}.</p>
                <input type="hidden" name="op" value="disable2fa" />
                <Field label={L('Password to turn it off', 'Nenosiri ili kuizima')} name="password" type="password" required />
                <Button kind="danger">{L('Turn off', 'Zima')}</Button>
              </form>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted">{L('Protect your account with a code from an authenticator app.', 'Linda akaunti yako kwa namba kutoka programu ya uthibitisho.')}</p>
                <LinkButton href="/login/mfa-setup?next=/app/settings?tab=security">{L('Turn on two-factor', 'Washa uthibitisho wa hatua mbili')}</LinkButton>
              </>
            )}
          </Card>
          <Card title={L('Login details', 'Taarifa za kuingia')}>
            <p className="text-sm">Phone: {user.phoneE164 ?? '—'} {user.phoneVerifiedAt ? '(verified)' : ''}</p>
            <p className="text-sm">Email: {user.email ?? '—'} {user.emailVerifiedAt ? '(verified)' : user.email ? '(not verified)' : ''}</p>
            <form action={securityAction} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="op" value="email" />
              <div className="flex-1"><Field label={L('Add or change email', 'Ongeza au badilisha barua pepe')} name="email" type="email" /></div>
              <Button kind="ghost">{L('Send code', 'Tuma namba')}</Button>
            </form>
            <form action={securityAction} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="op" value="verifyEmail" />
              <div className="flex-1"><Field label={L('Email code', 'Namba ya barua pepe')} name="code" inputMode="numeric" /></div>
              <Button kind="ghost">{L('Verify', 'Thibitisha')}</Button>
            </form>
          </Card>
          <Card title={L('Active sessions', 'Vipindi vilivyo hai')}>
            <Table head={[L('Device', 'Kifaa'), 'IP', L('Last active', 'Mara ya mwisho')]} rows={sessions.map((s) => [(s.userAgent ?? 'Unknown').slice(0, 60), s.ip ?? '', when(s.lastSeenAt)])} />
            <form action={securityAction} className="mt-3"><input type="hidden" name="op" value="logoutAll" /><Button kind="ghost">{L('Log out everywhere', 'Toka kwenye vifaa vyote')}</Button></form>
          </Card>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Export your data', 'Pakua taarifa zako')}>
            <p className="mb-3 text-sm text-muted">{L('Download your contacts, consents and message history (CSV).', 'Pakua anwani, ridhaa na historia ya jumbe zako (CSV).')}</p>
            {owner && <form action={privacyAction}><input type="hidden" name="op" value="export" /><Button kind="navy">{L('Prepare export', 'Andaa upakuaji')}</Button></form>}
            <Table head={[L('Request', 'Ombi'), L('Status', 'Hali'), L('Date', 'Tarehe'), '']} rows={requests.map((r) => [r.type.startsWith('delete:') ? L('Delete person', 'Futa mtu') : S(r.type), S(r.status), when(r.createdAt), r.type === 'export' && r.status === 'completed' ? <a key="d" className="text-navy underline" href={`/app/download/data-export?id=${r.id}`}>{L('Download', 'Pakua')}</a> : ''])} empty={L('No requests yet.', 'Bado hakuna maombi.')} />
          </Card>
          {owner && (
            <Card title={L('Delete a person’s data', 'Futa taarifa za mtu')}>
              <p className="mb-3 text-sm text-muted">{L('When someone asks you to delete their data, we remove the contact, blank their message texts and keep only their number on your opt-out list so they are not messaged again.', 'Mtu akiomba taarifa zake zifutwe, tunaondoa anwani, tunafuta maandishi ya jumbe zake na kubaki na namba yake kwenye orodha ya waliojiondoa tu ili asitumiwe jumbe tena.')}</p>
              <form action={privacyAction} className="space-y-3">
                <input type="hidden" name="op" value="subject" />
                <Field label={L('Their phone number', 'Namba yao ya simu')} name="phone" required inputMode="tel" />
                <Button kind="danger">{L('Delete their data', 'Futa taarifa zao')}</Button>
              </form>
              <form action={privacyAction} className="mt-6 space-y-3 border-t border-line pt-4">
                <input type="hidden" name="op" value="deleteAccount" />
                <p className="text-sm font-semibold text-bad">{L('Close this account', 'Funga akaunti hii')}</p>
                <Field label={L('Type DELETE to confirm', 'Andika DELETE kuthibitisha')} name="confirm" required />
                <Button kind="danger">{L('Request account deletion', 'Omba kufuta akaunti')}</Button>
              </form>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
