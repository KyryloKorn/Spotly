import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { clearData, createPerson, hold, prague, server, signIn, spotId, sql, visitor, type Client } from './local.ts'

const start = prague(3, '12:00')
let anna: Client
let boris: Client
let viewer: Client
let admin: Client
let annaId: string
let borisId: string

before(async () => {
  clearData()
  const people = await Promise.all([createPerson(), createPerson(), createPerson('viewer'), createPerson('admin')])
  annaId = people[0].id
  borisId = people[1].id
  await hold(annaId, { spot: spotId('Desk 1'), start, minutes: 60, guests: 1 })
  await hold(borisId, { spot: spotId('Desk 2'), start, minutes: 60, guests: 1 })
  sql(`
    update public.bookings set status = 'confirmed', confirmed_at = now();
    insert into public.payments (kind, user_id, booking_id, amount_cents, currency)
      select 'booking', user_id, id, amount_cents, currency from public.bookings;
    insert into public.refunds (payment_id, amount_cents, reason)
      select id, amount_cents, 'customer_cancelled' from public.payments;
    insert into public.memberships (user_id, stripe_subscription_id, status, current_period_end)
      select id, 'sub_' || id, 'active', now() + interval '20 days' from public.profiles where role = 'customer';
    insert into public.activity_log (action, entity) values ('test', 'booking');
    insert into public.stripe_events (id, type) values ('evt_test', 'test');
  `)
  anna = await signIn(people[0].email)
  boris = await signIn(people[1].email)
  viewer = await signIn(people[2].email)
  admin = await signIn(people[3].email)
})
after(clearData)

const personal = ['bookings', 'payments', 'memberships', 'refunds'] as const

test('a customer sees only their own data', async () => {
  for (const [client, id] of [[anna, annaId], [boris, borisId]] as const) {
    for (const name of ['bookings', 'payments', 'memberships'] as const) {
      const { data } = await client.from(name).select('user_id')
      assert.deepEqual(data, [{ user_id: id }], name)
    }
    assert.equal((await client.from('refunds').select('id')).data?.length, 1)
    assert.deepEqual((await client.from('profiles').select('id')).data, [{ id }])
    assert.deepEqual((await client.from('activity_log').select('id')).data, [])
  }
})

test('staff sees everything except names, and nobody sees Stripe numbers of customers', async () => {
  for (const client of [viewer, admin]) {
    for (const name of personal) assert.equal((await client.from(name).select('id')).data?.length, 2, name)
    assert.equal((await client.from('activity_log').select('id')).data?.length, 1)
    assert.ok((await client.from('profiles').select('stripe_customer_id')).error)
  }
  assert.equal((await admin.from('profiles').select('name')).data?.length, 4)
  assert.equal((await viewer.from('profiles').select('name')).data?.length, 1, 'only their own')
})

test('the reports follow the same access rules', async () => {
  for (const client of [viewer, admin]) {
    assert.equal((await client.rpc('search_bookings')).data?.length, 2)
    assert.equal((await client.rpc('payment_totals')).data?.[0]?.payments, 2)
    assert.equal((await client.rpc('get_overview')).error, null)
  }
  assert.deepEqual((await anna.rpc('search_bookings').select('user_id')).data, [{ user_id: annaId }])
  assert.deepEqual((await anna.rpc('payment_totals')).data, [{ payments: 1, paid_cents: 400, refunded_cents: 400 }])
  assert.equal((await anna.rpc('get_overview')).error?.message, 'not_allowed')
  for (const name of ['search_bookings', 'search_payments', 'payment_totals', 'get_overview', 'get_problems'] as const) {
    assert.equal((await visitor.rpc(name)).error?.code, '42501', name)
  }
})

test('a visitor without an account sees the venue and nothing personal', async () => {
  assert.equal((await visitor.from('spots').select('id')).data?.length, 27)
  for (const name of [...personal, 'profiles', 'activity_log', 'stripe_events'] as const) {
    assert.equal((await visitor.from(name).select('*')).error?.code, '42501', name)
  }
})

test('taken times do not show who booked', async () => {
  const { data } = await visitor.rpc('get_availability', { p_date: start.slice(0, 10) })
  assert.equal(data?.length, 2)
  assert.deepEqual(Object.keys(data?.[0] ?? {}).sort(), ['ends_at', 'spot_id', 'starts_at'])
})

test('nobody can change a table directly, not even with the server key', async () => {
  for (const client of [visitor, anna, viewer, admin, server]) {
    const attempts = await Promise.all([
      client.from('bookings').update({ status: 'cancelled' }).eq('spot_id', spotId('Desk 2')),
      client.from('bookings').delete().eq('spot_id', spotId('Desk 2')),
      client.from('spots').update({ price_cents: 50 }).gt('id', 0),
      client.from('settings').update({ cancel_hours: 0 }).eq('id', true),
      client.from('profiles').update({ role: 'admin' }).eq('id', annaId),
      client.from('activity_log').insert({ action: 'fake', entity: 'booking' }),
    ])
    for (const { error } of attempts) assert.equal(error?.code, '42501')
  }
})

test('nobody can become staff through the sign-up form', () => {
  assert.equal(sql(`select role from public.profiles where id = '${annaId}'`), 'customer')
})

test('staff accounts cannot book', async () => {
  const id = sql(`select id from public.profiles where role = 'viewer'`)
  const { error } = await hold(id, { spot: spotId('Desk 3'), start, minutes: 60, guests: 1 })
  assert.equal(error?.message, 'not_allowed')
})

test('browsers can call only harmless functions, and reports only after signing in', () => {
  const open = (role: string) => sql(`
    select string_agg(p.oid::regprocedure::text, ', ' order by p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and has_function_privilege('${role}', p.oid, 'execute')
      and has_schema_privilege('${role}', n.oid, 'usage')
  `)
  const harmless = 'get_availability(date), quote_booking(integer,timestamp with time zone,integer,integer)'
  assert.equal(open('anon'), harmless)
  assert.equal(open('authenticated'), [
    'get_availability(date)', 'get_overview()', 'get_problems()', 'private.is_admin()', 'private.is_staff()',
    'payment_totals(text,payment_kind,date,date,boolean)', 'quote_booking(integer,timestamp with time zone,integer,integer)',
    'search_bookings(text,text)', 'search_payments(text,payment_kind,date,date,boolean)',
  ].join(', '))
})

test('every table has access rules turned on', () => {
  assert.equal(sql(`
    select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  `), '0')
})

test('every function that skips access rules has a fixed search path', () => {
  assert.equal(sql(`
    select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and not coalesce(p.proconfig::text like '%search_path=%', false)
  `), '0')
})
