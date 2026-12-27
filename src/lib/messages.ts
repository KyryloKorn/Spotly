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

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-IE', {
    style: 'currency', currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100)
}
