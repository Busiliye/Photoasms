import { admin } from '@photoasms/services';
import { staffAction } from '@/app/admin/actions';
import { Button, Card, Field, Notice, PageTitle, Select, Table } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

const ROLES: [string, string][] = [['support', 'Support'], ['finance', 'Finance'], ['super_admin', 'Super admin']];

export default async function Staff({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage([]);
  const staff = await admin.listStaff(getCtx(), p);
  return (
    <>
      <PageTitle sub="Two-factor authentication is mandatory for all staff.">Staff</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Team">
          <Table head={['Name', 'Email', 'Role', '2FA', '']} rows={staff.map((s) => [s.user.name ?? '—', s.user.email ?? '', s.role, s.user.totpEnabledAt ? 'on' : 'not set up', s.userId === p.userId ? 'you' : (
            <form key="f" action={staffAction} className="flex gap-1">
              <input type="hidden" name="userId" value={s.userId} />
              <select name="role" defaultValue={s.role} aria-label="Role" className="rounded border border-slate-300 bg-white px-1 text-sm">{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <Button name="op" value="role" kind="ghost">Set</Button>
              <Button name="op" value="remove" kind="danger">Remove</Button>
            </form>
          )])} />
        </Card>
        <Card title="Add staff">
          <form action={staffAction} className="space-y-3">
            <input type="hidden" name="op" value="create" />
            <Field label="Name" name="name" required />
            <Field label="Email" name="email" type="email" required />
            <Select label="Role" name="role" options={ROLES} />
            <Field label="Temporary password" name="password" type="password" required autoComplete="new-password" hint="Share it securely. They must set up two-factor at first login." />
            <Button>Create staff account</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
