import { lt, ls } from '@/lib/lt';
import Link from 'next/link';
import { contacts } from '@photoasms/services';
import { Card, PageTitle, Stat, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const L = await lt();
  const S = await ls();
  const p = await requireCustomer();
  const { id } = await params;
  const imp = await contacts.getImport(getCtx(), p, id);
  const split = imp.networkSplit as Record<string, number>;
  const done = imp.status !== 'processing';
  const processed = imp.validRows + imp.invalidRows + imp.duplicateRows;
  const pct = imp.totalRows ? Math.min(100, Math.round((done ? imp.totalRows : processed) / imp.totalRows * 100)) : 100;
  return (
    <>
      {!done && <meta httpEquiv="refresh" content="3" />}
      <PageTitle sub={`${L('Started', 'Ilianza')} ${when(imp.createdAt)}`}>{L('Import', 'Uingizaji')}: {imp.filename}</PageTitle>
      <div className="mb-4">
        <div className="mb-1 flex justify-between text-sm"><span>{done ? L('Import finished', 'Uingizaji umekamilika') : L('Importing…', 'Inaingiza…')}</span><span>{pct}%</span></div>
        <div role="progressbar" aria-label={L('Import progress', 'Maendeleo ya uingizaji')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-navy transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-xs text-muted">{(done ? imp.totalRows : processed).toLocaleString('en')} / {imp.totalRows.toLocaleString('en')} {L('rows checked', 'safu zimekaguliwa')}</p>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label={L('Status', 'Hali')} value={S(imp.status)} />
        <Stat label={L('Valid', 'Halali')} value={imp.validRows.toLocaleString('en')} sub={`${L('of', 'kati ya')} ${imp.totalRows.toLocaleString('en')} ${L('rows', 'safu')}`} />
        <Stat label={L('Invalid', 'Batili')} value={imp.invalidRows.toLocaleString('en')} />
        <Stat label={L('Duplicates', 'Zilizojirudia')} value={imp.duplicateRows.toLocaleString('en')} />
      </div>
      <Card title={L('Networks', 'Mitandao')}>
        <ul className="text-sm">{Object.entries(split).map(([n, c]) => <li key={n}>{n}: {c.toLocaleString('en')}</li>)}</ul>
        {!done && <p className="text-sm text-muted">{L('Processing… this page refreshes by itself.', 'Inachakatwa… ukurasa huu unajisasisha wenyewe.')}</p>}
        {imp.reportKey && <a className="mt-3 inline-block font-semibold text-navy underline" href={`/app/download/import-report?id=${imp.id}`}>{L('Download the import report (CSV)', 'Pakua ripoti ya uingizaji (CSV)')}</a>}
      </Card>
      <Link href="/app/contacts" className="mt-4 inline-block text-sm text-navy underline">← {L('Back to contacts', 'Rudi kwa waasiliani')}</Link>
    </>
  );
}
