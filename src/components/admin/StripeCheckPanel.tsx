import { compareNow } from '@/app/actions/admin'
import type { loadLastCheck } from '@/lib/admin'
import { formatMoney } from '@/lib/messages'
import { formatMoment } from '@/lib/time'
import { ActionButton } from './ActionButton'

type Props = { check: Awaited<ReturnType<typeof loadLastCheck>>; currency: string; timeZone: string; canChange: boolean }

export function StripeCheckPanel({ check, currency, timeZone, canChange }: Props) {
  const money = (cents: number) => formatMoney(cents, currency)
  const side = (sum: { paid: number; refunded: number } | null) => (
    sum ? `${money(sum.paid)}${sum.refunded > 0 ? `, ${money(sum.refunded)} returned` : ''}` : 'missing'
  )
  const result = check?.result
  const matches = result?.differenceCount === 0

  return (
    <section className="rounded-xl bg-white px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-xl font-bold">
            {!result ? 'Not compared with Stripe yet' : matches ? 'Spotly and Stripe match' : `Spotly and Stripe differ in ${result.differenceCount === 1 ? '1 payment' : `${result.differenceCount} payments`}`}
          </h2>
          <p className="mt-1 text-slate">
            {check
              ? `Checked ${formatMoment(check.at, timeZone)}, ${check.by ? `by ${check.by}` : 'automatically'}. Covers the last 90 days.`
              : 'The check also finds payments and refunds whose messages were lost.'}
          </p>
        </div>
        {canChange && <ActionButton action={compareNow} working="Asking Stripe…" look="main">Check with Stripe</ActionButton>}
      </div>

      {result && (
        <>
          <table className="mt-4 w-full max-w-xl [&_:is(td,th):not(:first-child)]:text-right [&_td]:border-t [&_td]:border-fog [&_td]:py-2 [&_td]:tabular-nums [&_th]:py-1 [&_th]:text-left [&_th]:text-sm [&_th]:font-normal [&_th]:text-slate">
            <thead><tr><th /><th>Paid</th><th>Returned</th><th>Kept</th></tr></thead>
            <tbody>
              {([['Spotly', result.spotly], ['Stripe', result.stripe]] as const).map(([name, sum]) => (
                <tr key={name}>
                  <td className="font-semibold">{name}</td>
                  <td>{money(sum.paid)}</td><td>{money(sum.refunded)}</td><td className="font-semibold">{money(sum.paid - sum.refunded)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.differences.length > 0 && (
            <ul className="mt-4 space-y-1">
              {result.differences.map((difference) => (
                <li key={`${difference.label} ${side(difference.spotly)} ${side(difference.stripe)}`}>
                  <span className="font-semibold">{difference.label}</span>: Spotly {side(difference.spotly)}; Stripe {side(difference.stripe)}
                </li>
              ))}
            </ul>
          )}
          {result.others > 0 && (
            <p className="mt-4 text-sm text-slate">
              {result.others === 1 ? '1 more payment' : `${result.others} more payments`} in this Stripe account did not come from bookings or memberships saved here.
            </p>
          )}
          {result.failed > 0 && (
            <p className="mt-4 font-semibold text-brick">
              {result.failed === 1 ? '1 question to Stripe failed.' : `${result.failed} questions to Stripe failed.`} Check again later.
            </p>
          )}
        </>
      )}
    </section>
  )
}
