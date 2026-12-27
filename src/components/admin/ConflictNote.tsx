import Link from 'next/link'
import { loadProblems } from '@/lib/admin'
import { userClient } from '@/lib/supabase/server'

/** Changes never touch bookings that are already paid, so the person is told about them. */
export async function ConflictNote() {
  const count = (await loadProblems(await userClient())).filter(({ kind }) => kind === 'booking_conflict').length
  if (count === 0) return null
  return (
    <p className="mb-6 rounded-xl border-l-8 border-sun bg-white px-5 py-4">
      {count === 1
        ? '1 paid booking does not fit any more. It stays valid until you cancel it.'
        : `${count} paid bookings do not fit any more. They stay valid until you cancel them.`}{' '}
      <Link href="/admin" className="text-link">See the list</Link>
    </p>
  )
}
