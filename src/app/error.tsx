'use client'

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-20">
      <h1 className="text-3xl font-bold tracking-tight">Something went wrong</h1>
      <p className="mt-3 text-slate">Spotly could not load this page. Try again in a moment.</p>
      <button type="button" onClick={reset} className="button mt-6">Try again</button>
    </main>
  )
}
