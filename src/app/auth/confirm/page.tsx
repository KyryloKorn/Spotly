import { redirect } from 'next/navigation'
import { confirmAccount } from '@/app/actions/account'

export const metadata = { title: 'Confirm your email' }

// Opening the link changes nothing, because mail programs open links by themselves to check them.
export default async function ConfirmPage({ searchParams }: PageProps<'/auth/confirm'>) {
  const { token_hash: token } = await searchParams
  if (typeof token !== 'string' || !token) redirect('/sign-in?link=expired')
  return (
    <main className="mx-auto max-w-sm px-4 py-14">
      <h1 className="text-3xl font-bold tracking-tight">Confirm your email</h1>
      <p className="mt-3 text-slate">
        Continue only if you have just created a Spotly account yourself. After that, sign in with your password.
      </p>
      <form action={confirmAccount} className="mt-6 grid">
        <input type="hidden" name="token" value={token} />
        <button className="button">Confirm my email</button>
      </form>
    </main>
  )
}
