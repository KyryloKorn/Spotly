import type { Tables } from './database.types.ts'

type Membership = Pick<Tables<'memberships'>, 'status' | 'current_period_end' | 'ends_at'>

export type MembershipView =
  | { state: 'none' | 'ended' }
  | { state: 'active'; renewsAt: string }
  | { state: 'ending'; endsAt: string }
  | { state: 'unpaid' }

/** What a person sees about their membership. Pass all of their memberships, the newest first. */
export function describeMembership(memberships: Membership[]): MembershipView {
  const active = memberships.find(({ status }) => status === 'active' || status === 'trialing')
  if (active) {
    return active.ends_at
      ? { state: 'ending', endsAt: active.ends_at }
      : { state: 'active', renewsAt: active.current_period_end }
  }
  if (memberships.some(({ status }) => status === 'past_due' || status === 'unpaid' || status === 'paused')) {
    return { state: 'unpaid' }
  }
  return { state: memberships.some(({ status }) => status === 'canceled') ? 'ended' : 'none' }
}
