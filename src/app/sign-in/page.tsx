import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/AuthForm'
import { safePath } from '@/lib/safe-path'
import { getViewer } from '@/lib/supabase/server'

export const metadata = { title: 'Sign in' }

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { next, link } = await searchParams
  if (await getViewer()) redirect(safePath(next))
  return (
    <main className="mx-auto max-w-sm px-4 py-14">
      <AuthForm
        mode="sign-in"
        next={safePath(next)}
        notice={link === 'expired' ? 'This link was already used or is too old. Sign in, or create the account again.' : undefined}
      />
    </main>
  )
}
