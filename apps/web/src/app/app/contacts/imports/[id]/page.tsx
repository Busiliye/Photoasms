import Link from 'next/link';
import { contacts } from '@photoasms/services';
import { Card, PageTitle, Stat, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireCustomer();
  const { id } = await params;
  const imp = await contacts.getImport(getCtx(), p, id);
  const split = imp.networkSplit as Record<string, number>;
  const done = imp.status !== 'processing';
  return (
    <>
      {!done && <meta httpEquiv="refresh" content="3" />}
      <PageTitle sub={`Started ${when(imp.createdAt)}`}>Import: {imp.filename}</PageTitle>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Status" value={imp.status} />
        <Stat label="Valid" value={imp.validRows.toLocaleString('en')} sub={`of ${imp.totalRows.toLocaleString('en')} rows`} />
        <Stat label="Invalid" value={imp.invalidRows.toLocaleString('en')} />
        <Stat label="Duplicates" value={imp.duplicateRows.toLocaleString('en')} />
      </div>
      <Card title="Networks">
        <ul className="text-sm">{Object.entries(split).map(([n, c]) => <li key={n}>{n}: {c.toLocaleString('en')}</li>)}</ul>
        {!done && <p className="text-sm text-muted">Processing… this page refreshes by itself.</p>}
        {imp.reportKey && <a className="mt-3 inline-block font-semibold text-navy underline" href={`/app/download/import-report?id=${imp.id}`}>Download the import report (CSV)</a>}
      </Card>
      <Link href="/app/contacts" className="mt-4 inline-block text-sm text-navy underline">← Back to contacts</Link>
    </>
  );
}
