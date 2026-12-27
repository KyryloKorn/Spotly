import { useEffect, useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'

export type Quote = { price_cents: number; discount_cents: number; currency: string }
type Answer = { key: string; quote?: Quote; code?: string }

/** Asks the database for the price, so the shown price is the one that will be charged. */
export function useQuote(request: { spotId: number; start: string; minutes: number; guests: number } | null) {
  const key = request ? JSON.stringify(request) : ''
  const [answer, setAnswer] = useState<Answer>({ key: '' })

  useEffect(() => {
    if (!key) return
    let ignore = false
    const { spotId, start, minutes, guests } = JSON.parse(key) as NonNullable<typeof request>
    void browserClient()
      .rpc('quote_booking', { p_spot_id: spotId, p_start: start, p_minutes: minutes, p_guests: guests })
      .then(({ data, error }) => {
        if (!ignore) setAnswer({ key, quote: data?.[0], code: error ? error.message : undefined })
      })
    return () => {
      ignore = true
    }
  }, [key])

  return answer.key === key ? answer : { key }
}
