// Texts for the short error codes that come from the database.
const messages: Record<string, string> = {
  spot_taken: 'Someone just took this place. Choose another one or a different time.',
  spot_unavailable: 'This place is closed at the moment.',
  hold_exists: 'You already have a place waiting for payment. Pay for it or cancel it first.',
  not_allowed: 'Only customer accounts can book.',
  hold_expired: 'The time to pay is over. Choose the place again.',
  payment_unavailable: 'The payment page did not open. Nothing was charged. Try again in a moment.',
  already_paid: 'This booking is already paid.',
  booking_not_found: 'This booking does not exist.',
  already_started: 'This booking has already started, so it cannot be cancelled.',
  refund_rule_changed: 'The time for a free cancellation has just passed. Check the new conditions.',
  not_confirmed: 'This booking is not active.',
  already_member: 'You already have a membership.',
  no_membership: 'There is no membership to manage yet.',
  portal_unavailable: 'The page of Stripe did not open. Try again in a moment.',
  admins_only: 'Only administrators can change this.',
  already_over: 'This visit is already over, so it cannot be cancelled.',
  too_early: 'It is too early for that. Try again when the visit starts.',
  refund_not_failed: 'This refund does not need you any more.',
  too_many_attempts: 'Too many attempts. Wait a while and try again.',
  price_too_low: 'Stripe refuses very small payments, so the shortest visit must cost at least €1, also with the member discount.',
  name_taken: 'Another place already has this name.',
  member_window_too_short: 'Members must be able to book at least as far ahead as everyone else.',
  bad_request: 'Some of the values are not possible. Check them and save again.',
  stripe_unavailable: 'Stripe did not answer. Try again in a moment.',
  signed_out: 'Your session has ended. Sign in and try again.',
  in_the_past: 'This time has already passed.',
  too_far_ahead: 'This date is too far ahead.',
  closed: 'We are closed on this day.',
  outside_hours: 'This is outside our opening hours.',
  wrong_guests: 'This place does not fit that many people.',
  wrong_length: 'This place cannot be booked for that long.',
}

export function messageFor(code: string | undefined): string {
  return messages[code ?? ''] ?? 'That did not work. Check your connection and try again.'
}

/** Reads an amount typed by a person, such as 4.50 or 4,5. */
export function toCents(text: string): number | null {
  const match = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(text.trim())
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-IE', {
    style: 'currency', currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100)
}
