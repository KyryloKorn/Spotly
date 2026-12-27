import { PaymentButtons } from './PaymentButtons'

export type Hold = {
  id: string
  code: string
  spotId: number
  startsAt: string
  endsAt: string
  title: string
  payUntil: string
  expiresAt: string
}

export function HoldNotice({ hold, onCancelled }: { hold: Hold; onCancelled: () => void }) {
  return (
    <section aria-label="Waiting for payment" className="rounded-xl bg-pine px-5 py-4 text-white">
      <p className="mb-1 text-lg font-bold">{hold.title}</p>
      <PaymentButtons
        dark bookingId={hold.id} code={hold.code} payUntil={hold.payUntil} expiresAt={hold.expiresAt}
        onCancelled={onCancelled}
      />
    </section>
  )
}
