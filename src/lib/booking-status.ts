import type { Enums } from './database.types.ts'
import { formatMoney } from './messages.ts'
import { formatDate, formatTime, localTime } from './time.ts'

/** What Spotly returns: everything that was not returned by hand in Stripe, so sometimes nothing. */
type Refund = {
  amount_cents: number
  status: Enums<'refund_status'>
  reason: Enums<'refund_reason'>
  /** When a failed refund was returned in another way. */
  settled_at: string | null
}

export type BookingFacts = {
  status: Enums<'booking_status'>
  startsAt: string
  endsAt: string
  currency: string
  /** Null when nothing was paid. */
  payment: { amount_cents: number; returned_by_hand_cents: number; refund: Refund | null } | null
}

export type BookingView = {
  title: string
  /** One or two words for the list. */
  label: string
  note: string | null
  tone: 'good' | 'waiting' | 'over'
  upcoming: boolean
}

const bankTime = 'Banks usually need 5 to 10 days to show it.'

function refundNote({ status, settled_at: settledAt }: Refund, amount: string): string {
  if (settledAt) return `We returned ${amount} to you in another way.`
  if (status === 'failed') return `The refund of ${amount} did not go through. We will contact you about the money.`
  if (status === 'requested') return `The refund of ${amount} is on its way.`
  return `We returned ${amount} to your card. ${bankTime}`
}

/** The words for one booking, the same in the list and on its own page. */
export function describeBooking(facts: BookingFacts, now: Date): BookingView {
  const { status, payment, currency } = facts
  const byHand = payment?.returned_by_hand_cents ?? 0
  const returned = byHand > 0 ? `We returned ${formatMoney(byHand, currency)} to your card.` : null
  if (status === 'held') {
    return { title: 'Finish your payment', label: 'Not paid yet', note: null, tone: 'waiting', upcoming: true }
  }
  if (status === 'confirmed') {
    const note = returned && `${returned} ${bankTime}`
    if (Date.parse(facts.endsAt) <= now.getTime()) {
      return { title: 'Thank you for your visit', label: 'Finished', note, tone: 'over', upcoming: false }
    }
    return { title: 'Your place is booked', label: 'Booked', note, tone: 'good', upcoming: true }
  }
  if (!payment) {
    return {
      title: 'This booking was not paid', label: 'Not paid', tone: 'over', upcoming: false,
      note: 'The place is free again, and nothing was charged.',
    }
  }

  const { refund } = payment
  const late = refund?.reason === 'late_payment'
  const view = { title: late ? 'This place was already taken' : 'Booking cancelled', tone: 'over', upcoming: false } as const
  const start = late ? 'Your payment arrived after the place was given to someone else.' : null
  const text = (...parts: (string | null)[]) => parts.filter(Boolean).join(' ')
  if (byHand === payment.amount_cents) return { ...view, label: 'Refunded', note: text(start, returned, bankTime) }
  if (!refund) {
    const kept = formatMoney(payment.amount_cents - byHand, currency)
    return {
      ...view, label: byHand > 0 ? 'Partly refunded' : 'Cancelled, no refund',
      note: text(returned, `It was cancelled too close to the start, so ${kept} was not returned.`),
    }
  }
  const refundLabels = { requested: 'Refund on its way', succeeded: 'Refunded', failed: 'Refund failed' }
  return {
    ...view, label: refund.settled_at ? 'Refunded' : refundLabels[refund.status],
    note: text(start, returned, refundNote(refund, formatMoney(refund.amount_cents, currency))),
  }
}

export function cancelDeadline(startsAt: string, cancelHours: number): Date {
  return new Date(Date.parse(startsAt) - cancelHours * 3_600_000)
}

/** What a customer has to know about the money before paying. */
export function refundRule(startsAt: string, cancelHours: number, timeZone: string, now: Date): string {
  const deadline = cancelDeadline(startsAt, cancelHours)
  if (deadline <= now) {
    return `No refund if you cancel, because the visit starts in less than ${cancelHours === 1 ? 'an hour' : `${cancelHours} hours`}.`
  }
  const { date, minutes } = localTime(deadline, timeZone)
  return `Free cancellation until ${formatDate(date)}, ${formatTime(minutes)}. After that the money is not returned.`
}
