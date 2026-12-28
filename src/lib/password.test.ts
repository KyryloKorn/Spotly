import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEasyToGuess } from './password.ts'

const email = 'anna.novakova@example.com'

test('refuses long passwords that everyone would try first', () => {
  for (const password of [
    '123456789012', '210987654321', 'passwordpassword', 'Password2026!', 'qwertyuiop12', 'aaaaaaaaaaaa', 'abababababab',
    'abcdefghijkl', 'asdfghjkl123', 'Spotly-123456', 'annanovakova1', 'Novakova2026',
  ]) assert.equal(isEasyToGuess(password, email), true, password)
})

test('accepts phrases and random passwords', () => {
  for (const password of [
    'correct horse battery', 'only-for-local-tests', 'modrá kočka pije čaj', 'xK7#pQ2m!vR9', 'gT4wZ8nB1cLs', 'zelena-tramvaj-22',
  ]) assert.equal(isEasyToGuess(password, email), false, password)
})
