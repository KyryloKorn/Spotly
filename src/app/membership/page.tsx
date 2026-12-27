import Link from 'next/link'
import { KeepFresh } from '@/components/booking/KeepFresh'
import { TestCardNote } from '@/components/booking/TestCardNote'
import { StripeButton } from '@/components/StripeButton'
import { membershipPrice } from '@/lib/membership'
import { describeMembership } from '@/lib/membership-view'
import { formatMoney } from '@/lib/messages'
import { stripeClient } from '@/lib/stripe'
import { getViewer, userClient } from '@/lib/supabase/server'
import { formatDate, localTime } from '@/lib/time'

export const metadata = { title: 'Membership' }

export default async function MembershipPage({ searchParams }: PageProps<'/membership'>) {
  const [{ joined, changed }, viewer, supabase] = await Promise.all([searchParams, getViewer(), userClient()])
  const [{ data: settings }, memberships, price] = await Promise.all([
    supabase.from('settings').select('*').single().throwOnError(),
    viewer
      ? supabase.from('memberships').select('status, current_period_end, ends_at')
        .eq('user_id', viewer.id).order('created_at', { ascending: false }).throwOnError()
      : { data: [] },
    process.env.STRIPE_SECRET_KEY ? membershipPrice(stripeClient(), process.env.STRIPE_MEMBERSHIP_PRICE_ID) : null,
  ])

  const view = describeMembership(memberships.data)
  const day = (moment: string) => formatDate(localTime(new Date(moment), settings.time_zone).date)
  const open = view.state === 'none' || view.state === 'ended'
  // The person came back from Stripe, but its message has not arrived yet.
  const confirming = joined === '1' && open
  const monthly = price && formatMoney(price.amount, price.currency)

  return (
    <main className="mx-auto grid max-w-4xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1fr_20rem]">
      <div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Spotly membership</h1>
        <p className="mt-3 text-lg text-slate">For people who work here every week.</p>
        <dl className="mt-8 divide-y divide-fog border-y border-fog [&_dd]:text-slate [&_dt]:font-semibold [&>div]:grid [&>div]:gap-x-6 [&>div]:py-4 sm:[&>div]:grid-cols-[13rem_1fr]">
          <div>
            <dt>{settings.member_discount_percent}% off</dt>
            <dd>Every desk and the meeting room, taken off before you pay.</dd>
          </div>
          <div>
            <dt>{settings.member_window_days} days ahead</dt>
            <dd>Book before others, who can plan only {settings.booking_window_days} days ahead.</dd>
          </div>
          <div>
            <dt>Cancel any time</dt>
            <dd>Your benefits stay until the end of the month you paid for.</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-slate">Café tables have the same deposit for everyone.</p>
      </div>

      <section aria-label="Your membership" className="self-start rounded-xl bg-white p-6">
        {confirming ? (
          <>
            <h2 className="text-xl font-bold">We are confirming your payment</h2>
            <KeepFresh
              quick="This usually takes a few seconds. The page changes by itself."
              slow="This takes longer than usual. You can close this page, your membership will start as soon as the payment is confirmed."
            />
          </>
        ) : open ? (
          <>
            {view.state === 'ended' && <p className="mb-3 text-slate">Your last membership has ended.</p>}
            {monthly ? (
              <>
                <p><span className="text-4xl font-bold tabular-nums">{monthly}</span> <span className="text-slate">per month</span></p>
                <p className="mt-2 text-slate">Renews every month until you cancel.</p>
              </>
            ) : (
              <p className="font-semibold">Joining is not possible at the moment. Please come back later.</p>
            )}
            {monthly && (
              <div className="mt-5">
                {!viewer ? <Link href="/sign-in?next=%2Fmembership" className="button">Sign in to join</Link>
                  : viewer.role !== 'customer' ? <p className="text-slate">Staff accounts cannot join.</p>
                    : (
                      <>
                        <StripeButton action="join">Join now</StripeButton>
                        <TestCardNote />
                      </>
                    )}
              </div>
            )}
          </>
        ) : (
          <>
            {changed === '1' && <KeepFresh />}
            <h2 className="text-xl font-bold">
              {view.state === 'unpaid' ? 'Your last payment did not work' : 'You are a member'}
            </h2>
            <p className="mt-2 mb-5 text-slate">
              {view.state === 'active' && (
                <>Next payment{monthly && <> of <strong className="text-ink">{monthly}</strong></>} on <strong className="text-ink">{day(view.renewsAt)}</strong>.</>
              )}
              {view.state === 'ending' && <>Your benefits end on <strong className="text-ink">{day(view.endsAt)}</strong>. Nothing more will be charged.</>}
              {view.state === 'unpaid' && 'Your benefits are paused. Update your card and they come back at once.'}
            </p>
            <StripeButton action="manage" quiet={view.state !== 'unpaid'}>
              {view.state === 'unpaid' ? 'Update your card' : view.state === 'ending' ? 'Continue the membership' : 'Manage or cancel'}
            </StripeButton>
          </>
        )}
      </section>
    </main>
  )
}
