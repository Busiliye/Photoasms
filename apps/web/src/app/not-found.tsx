import Link from 'next/link';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-2xl font-bold text-navy">Page not found / Ukurasa haupatikani</h1>
      <Link href="/" className="mt-4 inline-block font-semibold text-navy underline">Home / Nyumbani</Link>
    </main>
  );
}
