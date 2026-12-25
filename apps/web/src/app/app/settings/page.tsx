import Link from 'next/link';
import { auth, support } from '@photoasms/services';
import { privacyAction, profileAction, securityAction, teamAction } from '@/app/app/actions';
import { Button, Card, Field, LinkButton, Notice, PageTitle, Select, Table, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Settings' };

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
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
  const tabs: [string, string][] = [['profile', 'Business profile'], ['team', 'Team'], ['security', 'Security'], ['privacy', 'Privacy & data']];
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <Notice sp={sp} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Settings sections">
        {tabs.map(([k, l]) => <Link key={k} href={`/app/settings?tab=${k}`} aria-current={tab === k ? 'page' : undefined} className={`rounded-full px-3 py-1 text-sm font-medium ${tab === k ? 'bg-navy text-white' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}
      </nav>

      {tab === 'profile' && (
        <Card title="Business profile">
          <form action={profileAction} className="grid max-w-2xl gap-3 sm:grid-cols-2">
            <Field label="Business name" name="name" defaultValue={account.name} required />
            <Select label="Type" name="type" defaultValue={account.type} options={['business', 'ngo', 'school', 'church', 'government', 'individual']} />
            <Field label="TIN" name="tin" defaultValue={account.tin ?? ''} />
            <Field label="Registration number" name="regNo" defaultValue={account.regNo ?? ''} />
            <Select label="Language for notifications" name="locale" defaultValue={account.locale} options={[['en', 'English'], ['sw', 'Kiswahili']]} />
            <div className="text-sm"><span className="mb-1 block font-medium">Wallet currency</span>{account.walletCurrency} (fixed)</div>
            <div className="sm:col-span-2"><Button>Save profile</Button></div>
          </form>
        </Card>
      )}

      {tab === 'team' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Members">
            <Table head={['Name', 'Login', 'Role', '']} rows={members.map((m) => [m.user.name ?? '—', m.user.phoneE164 ?? m.user.email ?? '', m.role, owner && m.userId !== p.userId ? <form key="r" action={teamAction}><input type="hidden" name="op" value="remove" /><input type="hidden" name="userId" value={m.userId} /><button className="text-sm text-bad underline">Remove</button></form> : ''])} />
            <p className="mt-3 text-xs text-muted">Owner: everything, including billing, API keys and team. Manager: send, contacts, templates and reports. Agent: send and contacts, and sees only their own messages.</p>
          </Card>
          {owner && (
            <Card title="Invite a member">
              <form action={teamAction} className="space-y-3">
                <input type="hidden" name="op" value="invite" />
                <Field label="Name" name="name" />
                <Field label="Phone number or email" name="identifier" required />
                <Select label="Role" name="role" options={[['manager', 'Manager'], ['agent', 'Agent']]} />
                <Button>Send invitation</Button>
              </form>
            </Card>
          )}
        </div>
      )}

      {tab === 'security' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Password">
            <form action={securityAction} className="space-y-3">
              <input type="hidden" name="op" value="password" />
              <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
              <Field label="New password" name="next" type="password" required autoComplete="new-password" hint="At least 10 characters with a letter and a number." />
              <Button>Change password</Button>
            </form>
          </Card>
          <Card title="Two-factor authentication">
            {user.totpEnabledAt ? (
              <form action={securityAction} className="space-y-3">
                <p className="text-sm text-ok">On since {when(user.totpEnabledAt)}.</p>
                <input type="hidden" name="op" value="disable2fa" />
                <Field label="Password to turn it off" name="password" type="password" required />
                <Button kind="danger">Turn off</Button>
              </form>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted">Protect your account with a code from an authenticator app.</p>
                <LinkButton href="/login/mfa-setup?next=/app/settings?tab=security">Turn on two-factor</LinkButton>
              </>
            )}
          </Card>
          <Card title="Login details">
            <p className="text-sm">Phone: {user.phoneE164 ?? '—'} {user.phoneVerifiedAt ? '(verified)' : ''}</p>
            <p className="text-sm">Email: {user.email ?? '—'} {user.emailVerifiedAt ? '(verified)' : user.email ? '(not verified)' : ''}</p>
            <form action={securityAction} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="op" value="email" />
              <div className="flex-1"><Field label="Add or change email" name="email" type="email" /></div>
              <Button kind="ghost">Send code</Button>
            </form>
            <form action={securityAction} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="op" value="verifyEmail" />
              <div className="flex-1"><Field label="Email code" name="code" inputMode="numeric" /></div>
              <Button kind="ghost">Verify</Button>
            </form>
          </Card>
          <Card title="Active sessions">
            <Table head={['Device', 'IP', 'Last active']} rows={sessions.map((s) => [(s.userAgent ?? 'Unknown').slice(0, 60), s.ip ?? '', when(s.lastSeenAt)])} />
            <form action={securityAction} className="mt-3"><input type="hidden" name="op" value="logoutAll" /><Button kind="ghost">Log out everywhere</Button></form>
          </Card>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Export your data">
            <p className="mb-3 text-sm text-muted">Download your contacts, consents and message history (CSV).</p>
            {owner && <form action={privacyAction}><input type="hidden" name="op" value="export" /><Button kind="navy">Prepare export</Button></form>}
            <Table head={['Request', 'Status', 'Date', '']} rows={requests.map((r) => [r.type.startsWith('delete:') ? 'Delete person' : r.type.replace('_', ' '), r.status, when(r.createdAt), r.type === 'export' && r.status === 'completed' ? <a key="d" className="text-navy underline" href={`/app/download/data-export?id=${r.id}`}>Download</a> : ''])} empty="No requests yet." />
          </Card>
          {owner && (
            <Card title="Delete a person’s data">
              <p className="mb-3 text-sm text-muted">When someone asks you to delete their data, we remove the contact, blank their message texts and keep only their number on your opt-out list so they are not messaged again.</p>
              <form action={privacyAction} className="space-y-3">
                <input type="hidden" name="op" value="subject" />
                <Field label="Their phone number" name="phone" required inputMode="tel" />
                <Button kind="danger">Delete their data</Button>
              </form>
              <form action={privacyAction} className="mt-6 space-y-3 border-t border-line pt-4">
                <input type="hidden" name="op" value="deleteAccount" />
                <p className="text-sm font-semibold text-bad">Close this account</p>
                <Field label="Type DELETE to confirm" name="confirm" required />
                <Button kind="danger">Request account deletion</Button>
              </form>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
