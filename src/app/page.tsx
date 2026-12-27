import { BookingBoard } from '@/components/booking/BookingBoard'
import type { Hold } from '@/components/booking/HoldNotice'
import { describePeriod, parsePeriod, paymentDeadline } from '@/lib/booking'
import { getViewer, userClient } from '@/lib/supabase/server'
import { toMinutes } from '@/lib/time'
import { fitWish, type Venue } from '@/lib/venue'

type Database = Awaited<ReturnType<typeof userClient>>

async function loadVenue(supabase: Database, userId: string | undefined): Promise<Venue> {
  const [settings, zones, spots, hours, closedDays, membership] = await Promise.all([
    supabase.from('settings').select('*').single().throwOnError(),
    supabase.from('zones').select('*').order('position').throwOnError(),
    supabase.from('spots').select('*').order('id').throwOnError(),
    supabase.from('opening_hours').select('*').throwOnError(),
    supabase.from('closed_days').select('day').throwOnError(),
    userId
      ? supabase.from('memberships').select('id').eq('user_id', userId).eq('status', 'active')
        .gt('current_period_end', new Date(Date.now() - 86_400_000).toISOString()).limit(1).throwOnError()
      : { data: [] },
  ])
  return {
    settings: settings.data,
    zones: zones.data,
    spots: spots.data,
    hours: hours.data,
    closedDays: closedDays.data.map(({ day }) => day),
    windowDays: membership.data.length > 0 ? settings.data.member_window_days : settings.data.booking_window_days,
  }
}

async function loadHold(supabase: Database, userId: string, timeZone: string): Promise<Hold | null> {
  const { data } = await supabase
    .from('bookings')
    .select('id, code, spot_id, period, hold_expires_at, spots (name)')
    .eq('user_id', userId)
    .eq('status', 'held')
    .gt('hold_expires_at', new Date().toISOString())
    .maybeSingle()
    .throwOnError()
  if (!data) return null

  const period = parsePeriod(data.period)
  const { date, time } = describePeriod(period, timeZone)
  return {
    id: data.id,
    code: data.code,
    spotId: data.spot_id,
    ...period,
    title: `${data.spots.name}, ${date} ${time}`,
    payUntil: paymentDeadline(data.hold_expires_at).toISOString(),
    expiresAt: data.hold_expires_at,
  }
}

export default async function HomePage({ searchParams }: PageProps<'/'>) {
  const [params, viewer, supabase] = await Promise.all([searchParams, getViewer(), userClient()])
  const venue = await loadVenue(supabase, viewer?.id)
  const now = new Date()

  const text = (name: string) => (typeof params[name] === 'string' ? params[name] : undefined)
  const number = (name: string) => (text(name) ? Number(text(name)) : undefined)
  const time = text('time')
  const wish = fitWish({
    zoneId: number('zone'),
    date: text('date'),
    start: time && /^\d\d:\d\d$/.test(time) ? toMinutes(time) : undefined,
    minutes: number('minutes'),
    guests: number('guests'),
  }, venue, now)

  const [taken, hold] = await Promise.all([
    supabase.rpc('get_availability', { p_date: wish.date }).throwOnError(),
    viewer ? loadHold(supabase, viewer.id, venue.settings.time_zone) : null,
  ])
  const spotId = venue.spots.find((spot) => spot.id === number('spot') && spot.zone_id === wish.zoneId)?.id ?? null

  return (
    <main className="mx-auto max-w-7xl px-4 pt-8 pb-32 sm:px-6 xl:pb-12">
      <h1 className="mb-6 text-3xl font-bold tracking-tight sm:text-4xl">Where would you like to sit?</h1>
      <BookingBoard
        venue={venue}
        initialWish={wish}
        initialSpotId={spotId}
        initialTaken={taken.data}
        loadedAt={now.toISOString()}
        hold={hold}
        role={viewer?.role ?? null}
      />
    </main>
  )
}
