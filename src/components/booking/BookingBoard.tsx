'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import { payForPlace } from '@/app/actions/bookings'
import { refundRule } from '@/lib/booking-status'
import { messageFor } from '@/lib/messages'
import { formatDate, formatTime } from '@/lib/time'
import {
  bookingDates, describeSpot, fitWish, freeUntil, lengthChoices, matchesFilters, openingHours, recommend, startTimes,
  wishPeriod, zoneLimits, type Filter, type OwnBooking, type Taken, type Venue, type Wish,
} from '@/lib/venue'
import { FloorMap, type SpotView } from './FloorMap'
import { HoldNotice, type Hold } from './HoldNotice'
import { MapTools, type MapView } from './MapTools'
import { FloorPlan } from './plan/FloorPlan'
import { SearchForm } from './SearchForm'
import { SelectedSpot } from './SelectedSpot'
import { priceText, seatsText, SpotCard } from './SpotCard'
import { SpotList } from './SpotList'
import { useQuote } from './useQuote'
import { useTaken } from './useTaken'

type Props = {
  venue: Venue
  initialWish: Wish
  initialSpotId: number | null
  initialFilters: Filter[]
  initialTaken: Taken[]
  loadedAt: string
  own: OwnBooking[]
  hold: Hold | null
  role: 'customer' | 'viewer' | 'admin' | null
}

function searchFor(wish: Wish, spotId: number | null, filters: Filter[]): string {
  const search = new URLSearchParams({
    zone: String(wish.zoneId), date: wish.date, minutes: String(wish.minutes), guests: String(wish.guests),
  })
  if (wish.start !== null) search.set('time', formatTime(wish.start))
  if (spotId !== null) search.set('spot', String(spotId))
  if (filters.length > 0) search.set('with', filters.join(','))
  return `/?${search}`
}

/** Short notes from the map, long enough to be understood alone. */
function describeNote(note: string): string {
  return /^(For|Up to|Other)/.test(note) ? `Does not fit: ${note.toLowerCase()}` : note
}

// How large the plan is inside its window. Written out, because the content policy allows no inline styles.
const sizes = [
  'w-[46rem] max-w-none sm:w-full lg:h-full',
  'w-[68rem] max-w-none lg:h-[150%] lg:w-[150%]',
  'w-[92rem] max-w-none lg:h-[210%] lg:w-[210%]',
]

export function BookingBoard({ venue, initialWish, initialSpotId, initialFilters, initialTaken, loadedAt, own, hold, role }: Props) {
  const router = useRouter()
  const [now, setNow] = useState(() => new Date(loadedAt))
  const [wanted, setWanted] = useState(initialWish)
  const [spotId, setSpotId] = useState(initialSpotId)
  const [hoveredId, setHoveredId] = useState<number | null>(null)
  const [filters, setFilters] = useState(initialFilters)
  const [view, setView] = useState<MapView>('room')
  const [zoom, setZoom] = useState(0)
  const canvas = useRef<HTMLDivElement>(null)
  const middle = useRef({ x: 0.5, y: 0.5 })
  const panel = useRef<HTMLElement>(null)
  const goToPanel = useRef(false)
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
  const address = searchFor(wish, spotId, filters)
  useEffect(() => window.history.replaceState(null, '', address), [address])

  const period = wishPeriod(wish, settings.time_zone)
  const ownBooking = (id: number) => period && own.find((booking) => booking.spot_id === id
    && Date.parse(booking.startsAt) < period.end.getTime() && Date.parse(booking.endsAt) > period.start.getTime())
  const views: SpotView[] = venue.spots
    .filter((spot) => spot.zone_id === wish.zoneId)
    .map((spot) => {
      if (ownBooking(spot.id)) return { spot, state: 'mine', note: 'Yours' }
      const found = describeSpot(spot, wish, period, taken)
      if (found.state === 'free' && !matchesFilters(spot, filters)) return { spot, state: 'unsuitable', note: 'Filtered out' }
      return { spot, ...found }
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

  function chooseFromCard(id: number) {
    goToPanel.current = true
    setHoveredId(null)
    setProblem(undefined)
    setSpotId(id)
  }

  // The card disappears when its button is pressed, so the focus moves to the details of the place.
  useEffect(() => {
    if (goToPanel.current) panel.current?.focus()
    goToPanel.current = false
  }, [spotId])

  function changeZoom(next: number) {
    const window = canvas.current
    if (window) {
      middle.current = {
        x: (window.scrollLeft + window.clientWidth / 2) / window.scrollWidth,
        y: (window.scrollTop + window.clientHeight / 2) / window.scrollHeight,
      }
    }
    setZoom(next)
  }

  // The middle of the picture stays in place while zooming.
  useLayoutEffect(() => {
    const window = canvas.current
    if (!window) return
    window.scrollLeft = middle.current.x * window.scrollWidth - window.clientWidth / 2
    window.scrollTop = middle.current.y * window.scrollHeight - window.clientHeight / 2
  }, [zoom, view])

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

  const spots = views.map(({ spot }) => spot)
  const zone = venue.zones.find(({ id }) => id === wish.zoneId)
  const span = wish.start === null ? null
    : `${formatDate(wish.date)} ${formatTime(wish.start)}–${formatTime(wish.start + wish.minutes)}`
  const suggested = recommend(views.filter(({ state }) => state === 'free').map(({ spot }) => spot))
    .filter((spot) => spot.id !== spotId)
  const freeText = (id: number) => {
    const until = period && freeUntil(id, period, taken, settings.time_zone)
    return until === null ? 'Free until closing' : `Free until ${formatTime(until)}`
  }
  const shared = { views, selectedId: spotId, onSelect: select, className: sizes[zoom] ?? '' }
  const cleared = filters.length === 0 && spotId === null

  return (
    <div className="flex flex-col lg:grid lg:h-full lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="contents lg:flex lg:min-h-0 lg:flex-col lg:gap-6 lg:overflow-y-auto lg:border-r lg:border-fog lg:bg-white lg:p-5">
        <div className="order-1 grid shrink-0 gap-5 border-b border-fog bg-white p-4 lg:border-0 lg:p-0">
          {hold && <HoldNotice hold={hold} onCancelled={refresh} />}
          <SearchForm
            wish={wish} dates={dates} times={times} lengths={lengthChoices(venue, wish.zoneId)} maxGuests={maxGuests}
            chosen={filters} onChange={change} onFilter={setFilters}
          />
        </div>

        <section aria-label="Recommended places" className="order-3 flex flex-col gap-3 px-4 pt-6 pb-32 lg:p-0">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold">Recommended</h2>
            {!cleared && (
              <button type="button" onClick={() => { setFilters([]); setSpotId(null) }} className="text-link text-sm">Clear all</button>
            )}
          </div>
          {selected && (
            <SelectedSpot
              view={selected} all={spots} venue={venue} wish={wish} hours={hours} taken={taken} quote={quote}
              rule={period ? refundRule(period.start.toISOString(), settings.cancel_hours, settings.time_zone, now) : undefined}
              problem={problem ?? (code && messageFor(code))} role={role} ownCode={ownBooking(selected.spot.id)?.code}
              waitingForPayment={hold !== null} signInLink={`/sign-in?next=${encodeURIComponent(address)}`}
              busy={pending || leaving} panel={panel} onPay={pay} onClose={() => setSpotId(null)}
            />
          )}
          {suggested.length > 0 ? (
            <ul className="grid gap-3 sm:max-lg:grid-cols-2">
              {suggested.map((spot) => (
                <SpotCard
                  key={spot.id} spot={spot} all={spots} currency={settings.currency} freeUntil={freeText(spot.id)}
                  button={role === 'admin' || role === 'viewer' ? 'Open' : 'Book'}
                  onChoose={() => chooseFromCard(spot.id)} onHover={setHoveredId}
                />
              ))}
            </ul>
          ) : free === 0 && !loading && (
            <p className="text-slate">
              {span === null ? 'Choose another date to see free places.'
                : filters.length > 0 ? 'No free place has all of this. Try fewer wishes or another time.'
                  : 'Nothing is free at this time. Try another time or the other zone.'}
            </p>
          )}
        </section>
      </div>

      <section aria-label="Places" className="relative order-2 flex min-w-0 flex-col lg:min-h-0">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 lg:px-5">
          <div role="group" aria-label="Zone" className="flex rounded-lg bg-fog/70 p-1">
            {venue.zones.map((item) => (
              <button
                key={item.id} type="button" aria-pressed={item.id === wish.zoneId}
                onClick={() => item.id !== wish.zoneId && change({ zoneId: item.id })}
                className="h-9 rounded-md px-4 text-slate hover:text-ink aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-pine aria-pressed:shadow-sm"
              >
                {item.name}
              </button>
            ))}
          </div>
          <p role="status" className={loading ? 'text-slate' : ''}>
            {loading ? 'Checking free places…'
              : span === null ? (hours ? 'No times left on this date' : 'Closed on this date')
                : `${free} of ${views.length} free${filters.length > 0 ? ' with your wishes' : ''}, ${span}`}
          </p>
          {failed && (
            <p role="alert" className="w-full font-semibold text-brick">Free places could not be updated. We keep trying.</p>
          )}
        </div>

        <div
          ref={canvas}
          className={`min-h-0 flex-1 overflow-auto px-4 pb-4 transition-opacity lg:px-5 ${view === 'room' && zoom === 0 ? '' : 'lg:pb-32'} ${loading ? 'opacity-50' : ''}`}
        >
          {view === 'list' && <SpotList views={views} selectedId={spotId} onSelect={select} />}
          {view === 'map' && zone && <FloorMap key={zone.id} zone={zone} {...shared} />}
          {view === 'room' && zone && (
            <FloorPlan
              key={zone.id} zone={zone} {...shared} hoveredId={hoveredId} onHover={setHoveredId}
              tipFor={({ spot, state, note }) => ({
                title: `${spot.name}, ${seatsText(spot)}`, time: span, price: priceText(spot, settings.currency),
                state: spot.id === spotId && state === 'free' ? 'Chosen' : describeNote(note),
              })}
            />
          )}
        </div>
        <MapTools view={view} onView={setView} zoom={zoom} onZoom={changeZoom} />
      </section>
    </div>
  )
}
