'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { payForPlace } from '@/app/actions/bookings'
import { formatMoney, messageFor } from '@/lib/messages'
import { formatDate, formatLength, formatTime, isDate } from '@/lib/time'
import {
  bookingDates, describeSpot, fitWish, lengthChoices, openingHours, startTimes, wishPeriod, zoneLimits,
  type OwnBooking, type Taken, type Venue, type Wish,
} from '@/lib/venue'
import { DayBar } from './DayBar'
import { FloorMap, type SpotView } from './FloorMap'
import { HoldNotice, type Hold } from './HoldNotice'
import { SpotList } from './SpotList'
import { TestCardNote } from './TestCardNote'
import { useQuote } from './useQuote'
import { useTaken } from './useTaken'

type Props = {
  venue: Venue
  initialWish: Wish
  initialSpotId: number | null
  initialTaken: Taken[]
  loadedAt: string
  own: OwnBooking[]
  hold: Hold | null
  role: 'customer' | 'viewer' | 'admin' | null
}

function searchFor(wish: Wish, spotId: number | null): string {
  const search = new URLSearchParams({
    zone: String(wish.zoneId), date: wish.date, minutes: String(wish.minutes), guests: String(wish.guests),
  })
  if (wish.start !== null) search.set('time', formatTime(wish.start))
  if (spotId !== null) search.set('spot', String(spotId))
  return `/?${search}`
}

export function BookingBoard({ venue, initialWish, initialSpotId, initialTaken, loadedAt, own, hold, role }: Props) {
  const router = useRouter()
  const [now, setNow] = useState(() => new Date(loadedAt))
  const [wanted, setWanted] = useState(initialWish)
  const [spotId, setSpotId] = useState(initialSpotId)
  const [view, setView] = useState<'map' | 'list'>('map')
  const [problem, setProblem] = useState<string>()
  const [pending, startTransition] = useTransition()
  const [leaving, setLeaving] = useState(false)
  const firstDate = useRef(initialWish.date)

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // The Back button of the browser can bring this page back exactly as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      setLeaving(false)
      router.refresh()
    }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [router])

  // Time passes and the venue can change while the page is open, so the wish is fitted every time.
  const wish = fitWish(wanted, venue, now)
  const { settings } = venue
  const { taken, loading, failed, refresh } = useTaken(wish.date, { date: firstDate.current, taken: initialTaken })
  const address = searchFor(wish, spotId)
  useEffect(() => window.history.replaceState(null, '', address), [address])

  const period = wishPeriod(wish, settings.time_zone)
  const ownBooking = (id: number) => period && own.find((booking) => booking.spot_id === id
    && Date.parse(booking.startsAt) < period.end.getTime() && Date.parse(booking.endsAt) > period.start.getTime())
  const views: SpotView[] = venue.spots
    .filter((spot) => spot.zone_id === wish.zoneId)
    .map((spot) => {
      if (ownBooking(spot.id)) return { spot, state: 'mine', note: 'Yours' }
      return { spot, ...describeSpot(spot, wish, period, taken) }
    })
  const selected = views.find((item) => item.spot.id === spotId) ?? null
  const free = views.filter((item) => item.state === 'free').length

  const request = selected?.state === 'free' && period
    ? { spotId: selected.spot.id, start: period.start.toISOString(), minutes: wish.minutes, guests: wish.guests }
    : null
  const { quote, code } = useQuote(request)

  const dates = bookingDates(venue, now)
  const times = startTimes(venue, wish.date, wish.minutes, now)
  const hours = openingHours(venue, wish.date)
  const { maxGuests } = zoneLimits(venue, wish.zoneId)

  function change(part: Partial<Wish>) {
    setProblem(undefined)
    setWanted(fitWish({ ...wish, start: wish.start ?? wanted.start, ...part }, venue, new Date()))
    if (part.zoneId !== undefined) setSpotId(null)
  }

  function select(id: number) {
    setProblem(undefined)
    setSpotId(id === spotId ? null : id)
  }

  function pay() {
    if (!request) return
    startTransition(async () => {
      const result = await payForPlace(request)
      if (result.ok) {
        setLeaving(true)
        window.location.assign(result.url)
        return
      }
      setProblem(messageFor(result.code))
      void refresh()
      router.refresh()
    })
  }

  return (
    <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[20rem_1fr]">
      <div className="grid content-start gap-6">
        {hold && <HoldNotice hold={hold} onCancelled={refresh} />}

        <form className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-2" onSubmit={(event) => event.preventDefault()} aria-label="When and how many">
          <label className="grid gap-1.5 font-semibold">
            Date
            <input
              type="date" className="field font-normal" value={wish.date} min={dates.first} max={dates.last} required
              onChange={(event) => isDate(event.target.value) && change({ date: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 font-semibold">
            People
            <select className="field font-normal" value={wish.guests} onChange={(event) => change({ guests: Number(event.target.value) })}>
              {Array.from({ length: maxGuests }, (_, i) => i + 1).map((count) => <option key={count}>{count}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 font-semibold">
            From
            <select
              className="field font-normal" value={wish.start ?? ''} disabled={times.length === 0}
              onChange={(event) => change({ start: Number(event.target.value) })}
            >
              {times.length === 0 && <option value="">–</option>}
              {times.map((time) => <option key={time} value={time}>{formatTime(time)}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 font-semibold">
            For
            <select className="field font-normal" value={wish.minutes} onChange={(event) => change({ minutes: Number(event.target.value) })}>
              {lengthChoices(venue, wish.zoneId).map((length) => (
                <option key={length} value={length}>{formatLength(length)}</option>
              ))}
            </select>
          </label>
        </form>

        {selected ? (
          <section
            aria-label={selected.spot.name}
            className="fixed inset-x-0 bottom-0 z-10 max-h-[75dvh] overflow-y-auto border-t border-fog bg-white px-5 py-4 shadow-[0_-8px_30px_rgb(18_38_31/0.18)] xl:static xl:max-h-none xl:rounded-xl xl:border-0 xl:shadow-none"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-xl font-bold">{selected.spot.name}</h2>
              <button type="button" onClick={() => setSpotId(null)} className="text-link xl:hidden">Close</button>
            </div>
            <p className="text-slate">
              {selected.spot.seats === 1 ? '1 seat' : `${selected.spot.seats} seats`},{' '}
              {formatMoney(selected.spot.price_cents, settings.currency)}{' '}
              {selected.spot.price_type === 'hourly' ? 'per hour' : 'deposit'}
            </p>
            {hours && (
              <div className="mt-3">
                <DayBar
                  {...hours} timeZone={settings.time_zone} free={selected.state === 'free'}
                  taken={taken.filter((time) => time.spot_id === selected.spot.id)}
                  chosen={wish.start === null || selected.state === 'mine' ? null : { start: wish.start, minutes: wish.minutes }}
                />
              </div>
            )}

            <div className="mt-4" aria-live="polite">
              {selected.state === 'taken' && <p className="font-semibold">Taken at this time. Try another time or place.</p>}
              {selected.state === 'mine' && (
                <p>
                  <span className="font-semibold">This is your place.</span>{' '}
                  <Link href={`/bookings/${ownBooking(selected.spot.id)?.code}`} className="text-link">Open the booking</Link>
                </p>
              )}
              {selected.state === 'unsuitable' && (
                <p className="font-semibold">
                  {!selected.spot.active ? 'This place is closed at the moment.'
                    : wish.start === null ? 'No times are left on this date.'
                      : wish.guests > selected.spot.seats ? 'Too small for your group.'
                        : 'This place cannot be booked for that long.'}
                </p>
              )}
              {quote && (
                <p className="flex items-baseline justify-between">
                  <span>{selected.spot.price_type === 'hourly' ? `Total for ${formatLength(wish.minutes)}` : 'Deposit to pay now'}</span>
                  <span className="text-2xl font-bold tabular-nums">
                    {quote.discount_cents > 0 && (
                      <s className="mr-2 text-base font-normal text-slate">{formatMoney(quote.price_cents, quote.currency)}</s>
                    )}
                    {formatMoney(quote.price_cents - quote.discount_cents, quote.currency)}
                  </span>
                </p>
              )}
              {quote && selected.spot.type !== 'table' && settings.member_discount_percent > 0 && role !== 'admin' && role !== 'viewer' && (
                <p className="mt-1 text-sm text-slate">
                  {venue.isMember ? `Your member price, ${settings.member_discount_percent}% off.` : (
                    <>Members pay {formatMoney(quote.price_cents - Math.round(quote.price_cents * settings.member_discount_percent / 100), quote.currency)}. <Link href="/membership" className="text-link">See membership</Link></>
                  )}
                </p>
              )}
              {(problem ?? code) && <p role="alert" className="mt-2 font-semibold text-brick">{problem ?? messageFor(code)}</p>}
            </div>

            {request && role === null && (
              <Link href={`/sign-in?next=${encodeURIComponent(address)}`} className="button mt-3 w-full">Sign in to book</Link>
            )}
            {request && role === 'customer' && !hold && (
              <>
                <button type="button" onClick={pay} disabled={pending || leaving || !quote} className="button mt-3 w-full">
                  {pending || leaving ? 'Opening the payment page…'
                    : quote ? `Pay ${formatMoney(quote.price_cents - quote.discount_cents, quote.currency)}` : 'Pay'}
                </button>
                <TestCardNote />
              </>
            )}
            {request && role === 'customer' && hold && (
              <p className="mt-3 text-slate">You can book one place at a time. Pay for the other one or cancel it first.</p>
            )}
            {request && (role === 'admin' || role === 'viewer') && (
              <p className="mt-3 text-slate">Staff accounts cannot book.</p>
            )}
          </section>
        ) : (
          <p className="hidden text-slate xl:block">Choose a place on the map to see its price and free times.</p>
        )}
      </div>

      <section aria-label="Places" className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div role="group" aria-label="Zone" className="flex rounded-lg bg-fog/70 p-1">
            {venue.zones.map((zone) => (
              <button
                key={zone.id} type="button" aria-pressed={zone.id === wish.zoneId}
                onClick={() => zone.id !== wish.zoneId && change({ zoneId: zone.id })}
                className="h-9 rounded-md px-4 font-semibold text-slate hover:text-ink aria-pressed:bg-white aria-pressed:text-ink"
              >
                {zone.name}
              </button>
            ))}
          </div>
          <p role="status" className={loading ? 'text-slate' : 'font-semibold'}>
            {loading ? 'Checking free places…'
              : wish.start === null ? (hours ? 'No times left on this date' : 'Closed on this date')
                : `${free} of ${views.length} free, ${formatDate(wish.date)} ${formatTime(wish.start)}–${formatTime(wish.start + wish.minutes)}`}
          </p>
          <button type="button" className="text-link ml-auto" onClick={() => setView(view === 'map' ? 'list' : 'map')}>
            {view === 'map' ? 'Show as a list' : 'Show the map'}
          </button>
        </div>
        {failed && (
          <p role="alert" className="mt-3 font-semibold text-brick">
            Free places could not be updated. We keep trying.
          </p>
        )}

        <div className={`mt-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {view === 'list' ? (
            <SpotList views={views} selectedId={spotId} onSelect={select} />
          ) : (
            <>
              <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                {venue.zones.filter((zone) => zone.id === wish.zoneId).map((zone) => (
                  <FloorMap key={zone.id} zone={zone} views={views} selectedId={spotId} onSelect={select} />
                ))}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate">
                <li className="flex items-center gap-2"><span className="size-4 rounded border-2 border-pine bg-mint" />Free</li>
                <li className="flex items-center gap-2">
                  <svg className="size-4" aria-hidden="true"><rect width="16" height="16" rx="4" fill="url(#taken)" /></svg>
                  Taken
                </li>
                <li className="flex items-center gap-2"><span className="size-4 rounded border-2 border-dashed border-slate/60 bg-white" />Does not fit your request</li>
                <li className="flex items-center gap-2"><span className="size-4 rounded border-2 border-ink bg-sun" />Chosen</li>
              </ul>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
