import Link from 'next/link'
import { settleRefund } from '@/app/actions/admin'
import type { Problem } from '@/lib/admin'
import { formatMoney } from '@/lib/messages'
import { formatMoment } from '@/lib/time'
import { ActionButton } from './ActionButton'

const conflicts: Record<string, string> = {
  spot_off: 'the place is switched off',
  day_closed: 'the venue is closed on that day',
  outside_hours: 'it is outside the opening hours',
  too_many_guests: 'the place has too few seats now',
}

function describe(problem: Problem, timeZone: string): { title: string; text: string } {
  const amount = problem.amount_cents ? formatMoney(problem.amount_cents, problem.currency ?? 'eur') : ''
  const who = problem.person ?? 'a deleted account'
  switch (problem.kind) {
    case 'refund_failed':
      return { title: `Refund of ${amount} failed`, text: `Return the money to ${who} in another way, for example by bank transfer.` }
    case 'refund_waiting':
      return { title: `Refund of ${amount} is not finished`, text: `Compare with Stripe on the Payments page to try it again. It is for ${who}.` }
    case 'booking_refunded':
      return {
        title: `Booking of ${who} was refunded in Stripe`,
        text: `${problem.spot}, ${problem.since ? formatMoment(problem.since, timeZone) : ''}: all the money is back, but the place is still kept. Cancel the booking if nobody is coming.`,
      }
    case 'membership_unpaid':
      return { title: `Membership of ${who} is not paid`, text: 'Stripe tries the card again by itself. The benefits are paused until then.' }
    default:
      return {
        title: `Paid booking of ${who} does not fit any more`,
        text: `${problem.spot}, ${problem.since ? formatMoment(problem.since, timeZone) : ''}: ${conflicts[problem.detail ?? ''] ?? 'the rules have changed'}.`,
      }
  }
}

type Props = { problems: Problem[]; timeZone: string; canChange: boolean }

export function ProblemList({ problems, timeZone, canChange }: Props) {
  if (problems.length === 0) return null
  return (
    <section className="rounded-xl border-l-8 border-brick bg-white px-6 py-5">
      <h2 className="text-xl font-bold">Needs your attention</h2>
      <ul className="mt-2 divide-y divide-fog">
        {problems.map((problem) => {
          const { title, text } = describe(problem, timeZone)
          return (
            <li key={`${problem.kind} ${problem.booking_code ?? problem.since}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div>
                <p className="font-semibold">{title}</p>
                <p className="text-slate">{text}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {problem.booking_code && <Link href={`/admin/bookings/${problem.booking_code}`} className="text-link">Open {problem.booking_code}</Link>}
                {canChange && problem.kind === 'refund_failed' && problem.refund_id && (
                  <ActionButton
                    action={settleRefund.bind(null, problem.refund_id)}
                    confirm={{
                      question: 'Has the money been returned?', yes: 'Yes, it was returned', no: 'Not yet',
                      text: 'Spotly does not send anything now. It only remembers that this is done, and the customer sees it too.',
                    }}
                  >
                    Mark as returned
                  </ActionButton>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
