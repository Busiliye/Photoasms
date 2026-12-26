import { lt, ls } from '@/lib/lt';
import { admin } from '@photoasms/services';
import { staffAction } from '@/app/admin/actions';
import { Button, Card, Field, Notice, PageTitle, Select, Table } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';


export default async function Staff({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage([]);
  const L = await lt();
  const S = await ls();
  const staff = await admin.listStaff(getCtx(), p);
  const ROLES: [string, string][] = [['support', L('Support', 'Msaada')], ['finance', L('Finance', 'Fedha')], ['super_admin', L('Super admin', 'Msimamizi mkuu')]];
  return (
    <>
      <PageTitle sub={L('Two-factor authentication is mandatory for all staff.', 'Uthibitishaji wa hatua mbili ni lazima kwa wafanyakazi wote.')}>{L('Staff', 'Wafanyakazi')}</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('Team', 'Timu')}>
          <Table head={[L('Name', 'Jina'), L('Email', 'Barua pepe'), L('Role', 'Wadhifa'), '2FA', '']} rows={staff.map((s) => [s.user.name ?? '—', s.user.email ?? '', S(s.role), s.user.totpEnabledAt ? L('on', 'imewashwa') : L('not set up', 'haijawekwa'), s.userId === p.userId ? L('you', 'wewe') : (
            <form key="f" action={staffAction} className="flex gap-1">
              <input type="hidden" name="userId" value={s.userId} />
              <select name="role" defaultValue={s.role} aria-label={L('Role', 'Wadhifa')} className="rounded border border-slate-300 bg-white px-1 text-sm">{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <Button name="op" value="role" kind="ghost">{L('Set', 'Weka')}</Button>
              <Button name="op" value="remove" kind="danger">{L('Remove', 'Ondoa')}</Button>
            </form>
          )])} />
        </Card>
        <Card title={L('Add staff', 'Ongeza mfanyakazi')}>
          <form action={staffAction} className="space-y-3">
            <input type="hidden" name="op" value="create" />
            <Field label={L('Name', 'Jina')} name="name" required />
            <Field label={L('Email', 'Barua pepe')} name="email" type="email" required />
            <Select label={L('Role', 'Wadhifa')} name="role" options={ROLES} />
            <Field label={L('Temporary password', 'Nenosiri la muda')} name="password" type="password" required autoComplete="new-password" hint={L('Share it securely. They must set up two-factor at first login.', 'Lishiriki kwa usalama. Ni lazima aweke uthibitishaji wa hatua mbili anapoingia mara ya kwanza.')} />
            <Button>{L('Create staff account', 'Fungua akaunti ya mfanyakazi')}</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
