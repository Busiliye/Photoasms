export function LegalPage({ doc }: { doc: { title: string; updated: string; sections: [string, string][] } }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold text-navy">{doc.title}</h1>
      <p className="mt-1 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{doc.updated}</p>
      {doc.sections.map(([h, b], i) => (
        <section key={h} className="mt-6">
          <h2 className="text-lg font-semibold text-navy">{i + 1}. {h}</h2>
          <p className="mt-1 leading-relaxed">{b}</p>
        </section>
      ))}
    </article>
  );
}
