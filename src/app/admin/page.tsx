import { requireStaff } from '@/lib/supabase/server'

export const metadata = { title: 'Admin' }

export default async function AdminPage() {
  await requireStaff()
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Admin</h1>
      <p className="mt-3 text-slate">Bookings, payments and settings will appear here.</p>
    </>
  )
}
