import type { Enums } from './database.types.ts'

type Refund = {
  status: Enums<'refund_status'>
  reason: Enums<'refund_reason'>
  /** When a failed refund was returned in another way. */
  settled_at: string | null
}

export type BookingFacts = {
  status: Enums<'booking_status'>
  startsAt: string
  endsAt: string
  /** The refund of the payment, or null when nothing was paid. */
  payment: { refund: Refund | null } | null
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

function refundNote({ status, reason, settled_at: settledAt }: Refund, amount: string): string {
  const start = reason === 'late_payment' ? 'Your payment arrived after the place was given to someone else. ' : ''
  if (settledAt) return `${start}We returned ${amount} to you in another way.`
  if (status === 'failed') return `${start}The refund of ${amount} did not go through. We will contact you about the money.`
  if (status === 'requested') return `${start}The refund of ${amount} is on its way.`
  return `${start}We returned ${amount} to your card. ${bankTime}`
}

/** The words for one booking, the same in the list and on its own page. */
export function describeBooking(facts: BookingFacts, amount: string, now: Date): BookingView {
  const { status, payment } = facts
  if (status === 'held') {
    return { title: 'Finish your payment', label: 'Not paid yet', note: null, tone: 'waiting', upcoming: true }
  }
  if (status === 'confirmed') {
    if (Date.parse(facts.endsAt) <= now.getTime()) {
      return { title: 'Thank you for your visit', label: 'Finished', note: null, tone: 'over', upcoming: false }
    }
    return { title: 'Your place is booked', label: 'Booked', note: null, tone: 'good', upcoming: true }
  }
  if (!payment) {
    return {
      title: 'This booking was not paid', label: 'Not paid', tone: 'over', upcoming: false,
      note: 'The place is free again, and nothing was charged.',
    }
  }
  if (!payment.refund) {
    return {
      title: 'Booking cancelled', label: 'Cancelled, no refund', tone: 'over', upcoming: false,
      note: `It was cancelled too close to the start, so ${amount} was not returned.`,
    }
  }
  const refundLabels = { requested: 'Refund on its way', succeeded: 'Refunded', failed: 'Refund failed' }
  return {
    title: payment.refund.reason === 'late_payment' ? 'This place was already taken' : 'Booking cancelled',
    label: payment.refund.settled_at ? 'Refunded' : refundLabels[payment.refund.status], tone: 'over', upcoming: false,
    note: refundNote(payment.refund, amount),
  }
}

export function cancelDeadline(startsAt: string, cancelHours: number): Date {
  return new Date(Date.parse(startsAt) - cancelHours * 3_600_000)
}
