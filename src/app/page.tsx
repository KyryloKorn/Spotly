import { BookingBoard } from '@/components/booking/BookingBoard'
import type { Hold } from '@/components/booking/HoldNotice'
import { describePeriod, paymentDeadline } from '@/lib/booking'
import { refundRule } from '@/lib/booking-status'
import { loadBookings } from '@/lib/my-bookings'
import { getViewer, userClient } from '@/lib/supabase/server'
import { toMinutes } from '@/lib/time'
import { fitWish, readFilters, type OwnBooking, type Venue } from '@/lib/venue'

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
  const isMember = membership.data.length > 0
  return {
    settings: settings.data,
    zones: zones.data,
    spots: spots.data,
    hours: hours.data,
    closedDays: closedDays.data.map(({ day }) => day),
    isMember,
    windowDays: isMember ? settings.data.member_window_days : settings.data.booking_window_days,
  }
}

/** Bookings of this person that are still ahead: paid ones and the one that waits for payment. */
async function loadOwn(supabase: Database, userId: string, timeZone: string): Promise<{ own: OwnBooking[]; hold: Hold | null }> {
  const now = Date.now()
  const ahead = (await loadBookings(supabase, userId)).filter((booking) => (
    (booking.status === 'confirmed' || booking.status === 'held') && Date.parse(booking.endsAt) > now
  ))
  const held = ahead.find((booking) => booking.status === 'held')
  if (!held) return { own: ahead, hold: null }

  const { date, time } = describePeriod(held, timeZone)
  return {
    own: ahead,
    hold: {
      id: held.id,
      code: held.code,
      title: `${held.spots.name}, ${date} ${time}`,
      payUntil: paymentDeadline(held.hold_expires_at).toISOString(),
      expiresAt: held.hold_expires_at,
      rule: refundRule(held.startsAt, held.cancel_hours, timeZone, new Date(now)),
    },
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

  const [taken, { own, hold }] = await Promise.all([
    supabase.rpc('get_availability', { p_date: wish.date }).throwOnError(),
    viewer ? loadOwn(supabase, viewer.id, venue.settings.time_zone) : { own: [], hold: null },
  ])
  const spotId = venue.spots.find((spot) => spot.id === number('spot') && spot.zone_id === wish.zoneId)?.id ?? null

  return (
    <main className="lg:h-[calc(100dvh-4rem)] lg:min-h-[38rem]">
      <h1 className="sr-only">Where would you like to sit?</h1>
      <BookingBoard
        venue={venue}
        initialWish={wish}
        initialSpotId={spotId}
        initialFilters={readFilters(text('with'))}
        initialTaken={taken.data}
        loadedAt={now.toISOString()}
        own={own.map(({ code, spot_id, startsAt, endsAt }) => ({ code, spot_id, startsAt, endsAt }))}
        hold={hold}
        role={viewer?.role ?? null}
      />
    </main>
  )
}
