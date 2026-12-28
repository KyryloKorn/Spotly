import Form from 'next/form'
import Link from 'next/link'
import { Pager } from '@/components/admin/Pager'
import { ProblemList } from '@/components/admin/ProblemList'
import { StripeCheckPanel } from '@/components/admin/StripeCheckPanel'
import { StatusBadge } from '@/components/StatusBadge'
import { findPayments, loadLastCheck, loadProblems, readPaymentFilter } from '@/lib/admin'
import { formatMoney } from '@/lib/messages'
import { requireStaff, userClient } from '@/lib/supabase/server'
import { formatMoment } from '@/lib/time'

export const metadata = { title: 'Payments' }

type Payment = Awaited<ReturnType<typeof findPayments>>['payments'][number]

function RefundBadge({ payment: { refunds: refund, returned_by_hand_cents: byHand, currency } }: { payment: Payment }) {
  if (!refund || refund.amount_cents === 0) {
    return byHand > 0 ? <StatusBadge tone="over">{`${formatMoney(byHand, currency)} returned by hand`}</StatusBadge> : null
  }
  if (refund.settled_at) return <StatusBadge tone="over">Returned outside Stripe</StatusBadge>
  if (refund.status === 'failed') return <StatusBadge tone="bad">Refund failed</StatusBadge>
  return refund.status === 'requested'
    ? <StatusBadge tone="waiting">Refund on its way</StatusBadge>
    : <StatusBadge tone="over">Refunded</StatusBadge>
}

export default async function AdminPaymentsPage({ searchParams }: PageProps<'/admin/payments'>) {
  const [viewer, db, params] = await Promise.all([requireStaff(), userClient(), searchParams])
  const filter = readPaymentFilter(params)
  const [{ payments, totals }, problems, check, { data: settings }] = await Promise.all([
    findPayments(db, filter), loadProblems(db), loadLastCheck(db),
    db.from('settings').select('time_zone, currency').single().throwOnError(),
  ])
  const admin = viewer.role === 'admin'
  const money = (cents: number) => formatMoney(cents, settings.currency)

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Payments</h1>
      <div className="mt-6 space-y-6">
        <ProblemList
          problems={problems.filter(({ kind }) => kind !== 'booking_conflict')} timeZone={settings.time_zone} canChange={admin}
        />
        <StripeCheckPanel check={check} currency={settings.currency} timeZone={settings.time_zone} canChange={admin} />
      </div>

      <Form key={JSON.stringify(filter)} action="/admin/payments" className="mt-10 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_11rem_11rem_auto]">
        <label className="text-sm font-semibold">
          {viewer.role === 'admin' ? 'Name or booking code' : 'Booking code'}
          <input type="search" name="q" defaultValue={filter.q} maxLength={80} className="field mt-1 font-normal" />
        </label>
        <label className="text-sm font-semibold">
          Month
          <input type="month" name="month" defaultValue={filter.month} className="field mt-1 font-normal" />
        </label>
        <label className="text-sm font-semibold">
          Paid for
          <select name="kind" defaultValue={filter.kind} className="field mt-1 font-normal">
            <option value="">Everything</option>
            <option value="booking">Bookings</option>
            <option value="membership">Memberships</option>
          </select>
        </label>
        <label className="text-sm font-semibold">
          Refund
          <select name="refund" defaultValue={filter.refund} className="field mt-1 font-normal">
            <option value="">With and without</option>
            <option value="yes">With a refund</option>
            <option value="no">Without a refund</option>
          </select>
        </label>
        <button type="submit" className="button">Show</button>
      </Form>

      <p className="mt-6 mb-3 text-slate">
        {totals.payments === 1 ? '1 payment' : `${totals.payments} payments`}: {money(totals.paid_cents)} paid, {money(totals.refunded_cents)} returned,{' '}
        <strong className="text-ink">{money(totals.paid_cents - totals.refunded_cents)} kept</strong>
      </p>
      {payments.length > 0 && (
        <ul className="divide-y divide-fog overflow-hidden rounded-xl bg-white">
          {payments.map((payment) => (
            <li key={payment.id} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-5 py-3 lg:grid-cols-[12rem_1fr_1fr_5rem_13rem_4rem]">
              <span className="tabular-nums">{formatMoment(payment.paid_at, settings.time_zone)}</span>
              <span className="col-start-1 truncate text-slate lg:col-start-auto">{payment.profiles?.name ?? 'Deleted account'}</span>
              <span className="col-start-1 lg:col-start-auto">
                {payment.bookings ? (
                  <>{payment.bookings.spots.name}, <Link href={`/admin/bookings/${payment.bookings.code}`} className="text-link">{payment.bookings.code}</Link></>
                ) : 'Membership'}
              </span>
              <span className="col-start-2 row-start-1 text-right font-semibold tabular-nums lg:col-start-auto lg:row-start-auto">
                {formatMoney(payment.amount_cents, payment.currency)}
              </span>
              <span className="col-start-1 lg:col-start-auto"><RefundBadge payment={payment} /></span>
              <span className="col-start-1 lg:col-start-auto">
                {admin && payment.stripe_payment_intent_id && (
                  <a
                    href={`https://dashboard.stripe.com/test/payments/${payment.stripe_payment_intent_id}`} target="_blank" rel="noreferrer"
                    aria-label={`Open the payment of ${payment.profiles?.name ?? 'a deleted account'} in Stripe`} className="text-link"
                  >
                    Stripe
                  </a>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/payments" filter={filter} page={filter.page} total={totals.payments} />
    </>
  )
}
