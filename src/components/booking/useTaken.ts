import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'
import type { Taken } from '@/lib/venue'

const refreshEvery = 30_000

type Answer = { date: string; taken: Taken[] }

// Keeps the taken times of one date fresh. Live messages only say that something changed, the
// times themselves are always asked for again. A slow timer covers a lost live connection.
export function useTaken(date: string, initial: Answer) {
  const router = useRouter()
  const [answer, setAnswer] = useState(initial)
  const [failed, setFailed] = useState(false)
  const current = useRef(date)
  const lastRequest = useRef(0)

  const refresh = useCallback(async () => {
    lastRequest.current += 1
    const request = lastRequest.current
    const asked = current.current
    const { data, error } = await browserClient().rpc('get_availability', { p_date: asked })
    if (request !== lastRequest.current) return
    setFailed(error !== null)
    if (data) setAnswer({ date: asked, taken: data })
  }, [])

  useEffect(() => {
    current.current = date
    void refresh()
  }, [date, refresh])

  useEffect(() => {
    const supabase = browserClient()
    let waiting: ReturnType<typeof setTimeout> | undefined
    const soon = () => {
      clearTimeout(waiting)
      waiting = setTimeout(refresh, 100)
    }
    const whenVisible = () => {
      if (document.visibilityState === 'visible') soon()
    }

    const channel = supabase
      .channel('venue')
      .on('broadcast', { event: 'taken-times' }, ({ payload }) => {
        if (!Array.isArray(payload?.dates) || payload.dates.includes(current.current)) soon()
      })
      .on('broadcast', { event: 'venue-changed' }, () => router.refresh())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') soon()
      })
    const timer = setInterval(whenVisible, refreshEvery)
    document.addEventListener('visibilitychange', whenVisible)

    return () => {
      clearTimeout(waiting)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', whenVisible)
      void supabase.removeChannel(channel)
    }
  }, [refresh, router])

  return { taken: answer.taken, loading: answer.date !== date, failed, refresh }
}
