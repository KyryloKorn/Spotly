import { execSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'

// Runs the database tests in a second local Supabase, so they never touch the accounts and
// bookings of the first one. It is stopped afterwards, unless --keep is given.
//   npm run test:db
//   npm run test:db -- --keep tests/db/booking.test.ts
const stack = '.test-stack'
const args = process.argv.slice(2)
const keep = args.includes('--keep')
const files = args.filter((arg) => arg !== '--keep')

const migrations = readdirSync('supabase/migrations').sort()
const sources = ['supabase/config.jsonc', 'supabase/seed.sql', ...migrations.map((name) => `supabase/migrations/${name}`)]
const version = createHash('sha256').update(sources.map((file) => readFileSync(file, 'utf8')).join('\n')).digest('hex')
const versionFile = `${stack}/version`
const fresh = existsSync(versionFile) && readFileSync(versionFile, 'utf8') === version

if (!fresh) {
  rmSync(`${stack}/supabase/migrations`, { recursive: true, force: true })
  mkdirSync(`${stack}/supabase`, { recursive: true })
  for (const name of ['migrations', 'templates', 'seed.sql']) {
    cpSync(`supabase/${name}`, `${stack}/supabase/${name}`, { recursive: true })
  }
  const config = readFileSync('supabase/config.jsonc', 'utf8')
    .replace('"project_id": "spotly"', '"project_id": "spotly-test"')
    .replace(/\b54(32\d)\b/g, '55$1')
  if (!config.includes('"spotly-test"') || /\b5432\d\b/.test(config)) throw new Error('The test database is not separate')
  writeFileSync(`${stack}/supabase/config.jsonc`, config)
}

const supabase = (command: string) => execSync(`npx --no-install supabase ${command} --workdir ${stack}`, {
  stdio: ['ignore', 'ignore', 'pipe'],
})

let exitCode = 1
try {
  console.log('Starting the test database…')
  supabase('start')
  if (!fresh) {
    supabase('db reset')
    writeFileSync(versionFile, version)
  }
  exitCode = spawnSync(
    process.execPath,
    ['--test', '--test-concurrency=1', '--test-reporter=spec', ...(files.length > 0 ? files : ['tests/db/*.test.ts'])],
    { stdio: 'inherit' },
  ).status ?? 1
} finally {
  if (!keep) supabase('stop')
}
process.exit(exitCode)
