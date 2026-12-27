import type { ReactNode } from 'react'
import { AdminNav } from '@/components/admin/AdminNav'
import { requireStaff } from '@/lib/supabase/server'

// Every page asks for the role again: a layout is not loaded anew when someone moves between pages.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const viewer = await requireStaff()
  return (
    <main className="mx-auto max-w-7xl px-4 pt-4 pb-16 sm:px-6">
      <AdminNav />
      {viewer.role === 'viewer' && (
        <p className="mt-4 rounded-lg bg-mint px-4 py-2">You can look at everything here, but only an administrator can change it.</p>
      )}
      <div className="mt-8">{children}</div>
    </main>
  )
}
