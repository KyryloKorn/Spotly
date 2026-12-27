import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import Stripe from 'stripe'

type Item = Record<string, unknown> & { id: string }
export type Session = Item & { status: string; payment_status: string; expires_at: number }

/** A small stand-in for Stripe: payment pages and refunds, including its idempotency keys. */
export async function startFakeStripe() {
  const sessions = new Map<string, Session>()
  const refunds = new Map<string, Item>()
  const answers = new Map<string, Item>()
  let created = 0
  const state = { offline: false, refundStatus: 'succeeded' }

  const server = createServer(async (request, response) => {
    let text = ''
    for await (const chunk of request) text += chunk
    const form = new URLSearchParams(text)
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    }
    const refuse = (message: string) => send(400, { error: { type: 'invalid_request_error', message } })
    if (state.offline) return send(503, { error: { type: 'api_error', message: 'Stripe is down' } })

    const key = String(request.headers['idempotency-key'] ?? '')
    const known = answers.get(key)
    if (known) return send(200, known)

    const [, , ...path] = (request.url ?? '').split('?')[0]?.split('/') ?? []
    if (path[0] === 'checkout') {
      if (request.method === 'POST' && !path[2]) {
        created += 1
        const id = `cs_test_${created}_${process.pid}`
        const session: Session = {
          id, object: 'checkout.session', mode: form.get('mode'), status: 'open', payment_status: 'unpaid',
          url: `https://checkout.stripe.test/${id}`, payment_intent: null,
          amount_total: Number(form.get('line_items[0][price_data][unit_amount]')),
          currency: form.get('line_items[0][price_data][currency]'),
          metadata: { booking_id: form.get('metadata[booking_id]') },
          expires_at: Number(form.get('expires_at')),
        }
        sessions.set(id, session)
        answers.set(key, session)
        return send(200, session)
      }
      const session = sessions.get(path[2] ?? '')
      if (!session) return refuse('No such session')
      if (path[3] === 'expire') {
        if (session.status !== 'open') return refuse('Only open sessions can be expired')
        session.status = 'expired'
      }
      return send(200, session)
    }
    if (path[0] === 'refunds') {
      if (request.method === 'GET' && !path[1]) return send(200, { object: 'list', data: [...refunds.values()], has_more: false })
      if (request.method === 'GET') return send(200, refunds.get(path[1] ?? ''))
      const paidBack = [...refunds.values()].some((other) => other.payment_intent === form.get('payment_intent'))
      if (paidBack) return refuse('This payment has already been refunded')
      const refund = {
        id: `re_${refunds.size + 1}_${process.pid}`, object: 'refund', status: state.refundStatus,
        amount: Number(form.get('amount')), payment_intent: form.get('payment_intent'),
        metadata: { refund_id: form.get('metadata[refund_id]') },
      }
      refunds.set(refund.id, refund)
      answers.set(key, refund)
      return send(200, refund)
    }
    return refuse('Unknown address')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  const stripe = new Stripe('sk_test_stand_in', {
    host: '127.0.0.1', port: (server.address() as AddressInfo).port, protocol: 'http', maxNetworkRetries: 0,
  })

  /** What happens when a customer pays on the page of Stripe. */
  function pay(id: string): Session {
    const session = sessions.get(id)
    if (session?.status !== 'open') throw new Error('This payment page is closed')
    Object.assign(session, { status: 'complete', payment_status: 'paid', payment_intent: `pi_${id}` })
    return session
  }

  function reset(): void {
    for (const items of [sessions, refunds, answers]) items.clear()
    Object.assign(state, { offline: false, refundStatus: 'succeeded' })
  }

  return { stripe, sessions, refunds, state, pay, reset, forgetKeys: () => answers.clear(), close: () => server.close() }
}
