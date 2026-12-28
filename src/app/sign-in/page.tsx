import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/AuthForm'
import { safePath } from '@/lib/safe-path'
import { getViewer } from '@/lib/supabase/server'

export const metadata = { title: 'Sign in' }

const notices: Record<string, string> = {
  confirmed: 'Your email is confirmed. You can sign in now.',
  expired: 'This link was already used or is too old. Sign in, or create the account again.',
}

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { next, link } = await searchParams
  if (await getViewer()) redirect(safePath(next))
  return (
    <main className="mx-auto max-w-sm px-4 py-14">
      <AuthForm
        mode="sign-in"
        next={safePath(next)}
        notice={link === 'confirmed' || link === 'expired' ? notices[link] : undefined}
      />
    </main>
  )
}
