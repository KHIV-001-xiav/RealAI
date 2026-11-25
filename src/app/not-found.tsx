import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found">
      <span className="brand-mark">R<span>.</span></span>
      <p className="eyebrow">404 · PAGE NOT FOUND</p>
      <h1>That page isn&apos;t in this workspace.</h1>
      <p>The address may be incorrect, or this module may not exist yet.</p>
      <Link href="/" className="button button-primary">Return to overview</Link>
    </main>
  );
}