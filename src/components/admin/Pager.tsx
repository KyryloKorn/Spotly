import Link from 'next/link'
import { filterLink, pageSize } from '@/lib/admin'

type Props = { path: string; filter: Record<string, string | number>; page: number; total: number }

export function Pager({ path, filter, page, total }: Props) {
  const last = Math.max(Math.ceil(total / pageSize), 1)
  if (last === 1 && page === 1) return null
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center gap-5">
      {page > 1 && <Link href={filterLink(path, { ...filter, page: Math.min(page - 1, last) })} className="text-link">Previous</Link>}
      <span className="text-slate">Page {page} of {last}</span>
      {page < last && <Link href={filterLink(path, { ...filter, page: page + 1 })} className="text-link">Next</Link>}
    </nav>
  )
}
