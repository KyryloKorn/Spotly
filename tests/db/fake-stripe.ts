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
  const customers = new Map<string, Item>()
  const subscriptions = new Map<string, Item>()
  const invoices = new Map<string, Item>()
  const foreign: Item[] = []
  let created = 0
  const state = { offline: false, refundStatus: 'succeeded' }

  /** Every successful payment, with the money that went back. */
  function intents(): Item[] {
    const intent = (id: string, amount: unknown, more: object): Item => ({
      id, object: 'payment_intent', status: 'succeeded', amount_received: amount, created: inDays(0), metadata: {},
      latest_charge: {
        amount_refunded: [...refunds.values()].filter((refund) => refund.payment_intent === id && refund.status !== 'failed')
          .reduce((total, refund) => total + Number(refund.amount), 0),
      },
      ...more,
    })
    return [
      ...[...sessions.values()].filter(({ payment_intent }) => payment_intent)
        .map((session) => intent(String(session.payment_intent), session.amount_total, { metadata: session.metadata })),
      ...[...invoices.values()].filter(({ status }) => status === 'paid')
        .map((invoice) => intent(`pi_${invoice.id}`, invoice.amount_paid, { customer: invoice.customer })),
      ...foreign.map(({ id, amount }) => intent(id, amount, {})),
    ]
  }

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
    const query = new URLSearchParams((request.url ?? '').split('?')[1])
    const list = (items: Iterable<Item>) => send(200, {
      object: 'list', has_more: false,
      data: [...items].filter((item) => item.customer === query.get('customer')).reverse(),
    })
    if (path[0] === 'customers') {
      const customer = { id: `cus_${customers.size + 1}_${process.pid}`, object: 'customer' }
      customers.set(customer.id, customer)
      answers.set(key, customer)
      return send(200, customer)
    }
    if (path[0] === 'subscriptions') {
      if (!path[1]) return list(subscriptions.values())
      const subscription = subscriptions.get(path[1])
      return subscription ? send(200, subscription) : refuse('No such subscription')
    }
    if (path[0] === 'payment_intents') return send(200, { object: 'list', has_more: false, data: intents() })
    if (path[0] === 'invoice_payments') {
      const wanted = query.get('payment[payment_intent]')
      const data = [...invoices.values()].filter(({ id, status }) => status === 'paid' && (!wanted || wanted === `pi_${id}`))
        .map(({ id }) => ({ id: `inpay_${id}`, invoice: id, payment: { payment_intent: `pi_${id}` } }))
      return send(200, { object: 'list', has_more: false, data })
    }
    if (path[0] === 'invoices') return list(invoices.values())
    if (path[0] === 'billing_portal') return send(200, { id: 'bps_1', url: `https://billing.stripe.test/${form.get('customer')}` })
    if (path[0] === 'checkout' && request.method === 'GET' && !path[2]) return list(sessions.values())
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
          expires_at: Number(form.get('expires_at')), custom_text: { submit: { message: form.get('custom_text[submit][message]') } },
          customer: form.get('customer'), subscription: null,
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
      if (request.method === 'GET' && !path[1]) {
        const wanted = query.get('payment_intent')
        const data = [...refunds.values()].filter((refund) => !wanted || refund.payment_intent === wanted)
        return send(200, { object: 'list', data, has_more: false })
      }
      if (request.method === 'GET') return send(200, refunds.get(path[1] ?? ''))
      const paid = intents().find(({ id }) => id === form.get('payment_intent'))
      const left = Number(paid?.amount_received) - ((paid?.latest_charge as { amount_refunded: number })?.amount_refunded ?? 0)
      if (!paid || Number(form.get('amount')) > left) return refuse('Refund amount is greater than unrefunded amount')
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

  const inDays = (days: number) => Math.floor(Date.now() / 1000) + days * 86_400

  /** A customer joins on the page of Stripe: the subscription starts and the first invoice is paid. */
  function join(id: string): Item {
    const session = sessions.get(id)
    if (session?.status !== 'open') throw new Error('This payment page is closed')
    const subscription: Item = {
      id: `sub_${id}`, object: 'subscription', customer: session.customer, status: 'active',
      cancel_at: null, cancel_at_period_end: false, items: { data: [{ current_period_end: inDays(30) }] },
    }
    subscriptions.set(subscription.id, subscription)
    Object.assign(session, { status: 'complete', payment_status: 'paid', subscription: subscription.id })
    return subscription
  }

  function invoice(subscription: Item, change: object = {}): Item {
    const created = {
      id: `in_${invoices.size + 1}_${process.pid}`, object: 'invoice', customer: subscription.customer,
      status: 'paid', amount_paid: 2900, currency: 'eur', status_transitions: { paid_at: inDays(0) },
      parent: { subscription_details: { subscription: subscription.id } }, ...change,
    }
    invoices.set(created.id, created)
    return created
  }

  function reset(): void {
    for (const items of [sessions, refunds, answers, customers, subscriptions, invoices]) items.clear()
    foreign.length = 0
    Object.assign(state, { offline: false, refundStatus: 'succeeded' })
  }

  return { foreign, inDays, join, invoice, customers, subscriptions, stripe, sessions, refunds, state, pay, reset, forgetKeys: () => answers.clear(), close: () => server.close() }
}
