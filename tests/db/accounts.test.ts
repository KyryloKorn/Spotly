import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { confirmEmail } from '../../src/lib/confirm-email.ts'
import { clearData, createPerson, newVisitor, sql } from './local.ts'

before(clearData)
after(clearData)

const join = (email: string) => newVisitor().auth.signUp({ email, password: 'only-for-local-tests' })

// The raw answer still has small differences, which only Supabase could remove.
test('the sign-up form looks the same for a known and a new email', async () => {
  const known = await join((await createPerson()).email)
  const fresh = await join('new@test.example')
  for (const { data, error } of [known, fresh]) assert.deepEqual([error, data.session], [null, null])
  assert.deepEqual(Object.keys(known.data.user ?? {}).sort(), Object.keys(fresh.data.user ?? {}).sort())
})

test('the link in the email confirms the address, but signs nobody in', async () => {
  const email = 'link@test.example'
  await join(email)
  const token = sql(`select confirmation_token from auth.users where email = '${email}'`)
  const client = newVisitor()

  assert.equal(await confirmEmail(client, 'wrong'), false)
  assert.equal(await confirmEmail(client, token), true)
  assert.equal((await client.auth.getSession()).data.session, null)
  assert.equal(sql(`
    select (u.email_confirmed_at is not null) || ' ' || (select count(*) from auth.sessions where user_id = u.id)
    from auth.users as u where email = '${email}'
  `), 'true 0')
  assert.equal(await confirmEmail(client, token), false, 'the link works once')
})
