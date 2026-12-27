import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/** Changes single values in .env.local and keeps the rest. */
export function saveLocalEnv(values: Record<string, string>): void {
  const lines = existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(Boolean) : []
  const kept = lines.filter((line) => !Object.keys(values).some((name) => line.startsWith(`${name}=`)))
  const added = Object.entries(values).map(([name, value]) => `${name}=${value}`)
  writeFileSync('.env.local', [...kept, ...added, ''].join('\n'))
}
