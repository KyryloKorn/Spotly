import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/AuthForm'
import { safePath } from '@/lib/safe-path'
import { getViewer } from '@/lib/supabase/server'

export const metadata = { title: 'Create account' }

export default async function SignUpPage({ searchParams }: PageProps<'/sign-up'>) {
  const { next } = await searchParams
  if (await getViewer()) redirect(safePath(next))
  return (
    <main className="mx-auto max-w-sm px-4 py-14">
      <AuthForm mode="sign-up" next={safePath(next)} />
    </main>
  )
}
