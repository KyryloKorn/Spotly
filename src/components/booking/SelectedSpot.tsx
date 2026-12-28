import Link from 'next/link'
import type { RefObject } from 'react'
import { StatusBadge } from '@/components/StatusBadge'
import { formatMoney, messageFor } from '@/lib/messages'
import { formatLength } from '@/lib/time'
import type { Spot, Taken, Venue, Wish } from '@/lib/venue'
import { DayBar } from './DayBar'
import type { SpotView } from './FloorMap'
import { SpotSummary } from './SpotCard'
import { TestCardNote } from './TestCardNote'
import type { Quote } from './useQuote'

type Props = {
  view: SpotView
  all: Spot[]
  venue: Venue
  wish: Wish
  hours: { opens: number; closes: number } | null
  taken: Taken[]
  quote: Quote | undefined
  /** What happens to the money when the visit is cancelled. */
  rule: string | undefined
  problem: string | undefined
  role: 'customer' | 'viewer' | 'admin' | null
  /** The code of the visitor's own booking of this place at this time. */
  ownCode: string | undefined
  waitingForPayment: boolean
  signInLink: string
  busy: boolean
  panel: RefObject<HTMLElement | null>
  onPay: () => void
  onClose: () => void
}

function whyNot({ spot, note }: SpotView, wish: Wish): string {
  if (!spot.active) return 'This place is closed at the moment.'
  if (wish.start === null) return 'No times are left on this date.'
  if (wish.guests > spot.seats) return 'Too small for your group.'
  if (note === 'Filtered out') return 'It does not have everything you asked for.'
  return 'This place cannot be booked for that long.'
}

/** Price, free times and the way to pay. On small screens it covers the lower part of the page. */
export function SelectedSpot(props: Props) {
  const { view, all, venue, wish, hours, taken, quote, rule, problem, role, ownCode, waitingForPayment, signInLink, busy, panel, onPay, onClose } = props
  const { spot, state } = view
  const { settings } = venue
  const staff = role === 'admin' || role === 'viewer'
  const free = state === 'free'
  const money = (cents: number) => formatMoney(cents, quote?.currency ?? settings.currency)

  return (
    <section
      ref={panel} tabIndex={-1} aria-label={spot.name}
      className={`fixed inset-x-0 bottom-0 z-10 max-h-[75dvh] overflow-y-auto border-t border-fog bg-white px-5 py-4 shadow-[0_-8px_30px_rgb(18_38_31/0.18)] outline-none lg:static lg:max-h-none lg:shrink-0 lg:overflow-visible lg:rounded-xl lg:border-2 lg:p-3 lg:shadow-none ${free ? 'lg:border-sun lg:bg-sun/10' : ''}`}
    >
      <SpotSummary
        spot={spot} all={all} currency={settings.currency} look={free ? 'chosen' : state}
        badge={<StatusBadge tone={free ? 'waiting' : 'over'} className="text-xs">{free ? 'Chosen' : view.note}</StatusBadge>}
      />
      {hours && (
        <div className="mt-3">
          <DayBar
            {...hours} timeZone={settings.time_zone} free={free} taken={taken.filter((time) => time.spot_id === spot.id)}
            chosen={wish.start === null || state === 'mine' ? null : { start: wish.start, minutes: wish.minutes }}
          />
        </div>
      )}

      <div className="mt-3" aria-live="polite">
        {state === 'taken' && <p className="font-semibold">Taken at this time. Try another time or place.</p>}
        {state === 'mine' && (
          <p>
            <span className="font-semibold">This is your place.</span>{' '}
            <Link href={`/bookings/${ownCode}`} className="text-link">Open the booking</Link>
          </p>
        )}
        {state === 'unsuitable' && <p className="font-semibold">{whyNot(view, wish)}</p>}
        {quote && (
          <p className="flex items-baseline justify-between">
            <span>{spot.price_type === 'hourly' ? `Total for ${formatLength(wish.minutes)}` : 'Deposit to pay now'}</span>
            <span className="text-2xl font-bold tabular-nums">
              {quote.discount_cents > 0 && <s className="mr-2 text-base font-normal text-slate">{money(quote.price_cents)}</s>}
              {money(quote.price_cents - quote.discount_cents)}
            </span>
          </p>
        )}
        {quote && spot.type !== 'table' && settings.member_discount_percent > 0 && !staff && (
          <p className="mt-1 text-sm text-slate">
            {venue.isMember ? `Your member price, ${settings.member_discount_percent}% off.` : (
              <>Members pay {money(quote.price_cents - Math.round(quote.price_cents * settings.member_discount_percent / 100))}. <Link href="/membership" className="text-link">See membership</Link></>
            )}
          </p>
        )}
        {quote && rule && !staff && <p className="mt-2 text-sm font-semibold">{rule}</p>}
        {problem && <p role="alert" className="mt-2 font-semibold text-brick">{problem}</p>}
      </div>

      {free && role === null && <Link href={signInLink} className="button mt-3 w-full">Sign in to book</Link>}
      {free && role === 'customer' && !waitingForPayment && (
        <>
          <button type="button" onClick={onPay} disabled={busy || !quote} className="button mt-3 w-full">
            {busy ? 'Opening the payment page…' : quote ? `Pay ${money(quote.price_cents - quote.discount_cents)}` : 'Pay'}
          </button>
          <TestCardNote />
        </>
      )}
      {free && role === 'customer' && waitingForPayment && <p className="mt-3 text-slate">{messageFor('hold_exists')}</p>}
      {free && staff && <p className="mt-3 text-slate">Staff accounts cannot book.</p>}
      <button type="button" onClick={onClose} className="text-link mt-3 block text-sm">Choose another place</button>
    </section>
  )
}
