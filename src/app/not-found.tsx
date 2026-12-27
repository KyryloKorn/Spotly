import Link from 'next/link'

export const metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-20">
      <h1 className="text-3xl font-bold tracking-tight">This page does not exist</h1>
      <p className="mt-3 text-slate">The link may be old, or the page is not open to your account.</p>
      <Link href="/" className="button mt-6">Back to the map</Link>
    </main>
  )
}
