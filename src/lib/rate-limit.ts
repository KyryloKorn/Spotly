import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'

type Limit = { times: number; seconds: number }

// People in one café share an address, so an address may do more than one person.
export const limits = {
  /** Choosing a place and opening its payment page. */
  book: { person: { times: 10, seconds: 3600 }, address: { times: 40, seconds: 3600 } },
  /** Everything else that asks Stripe. */
  stripe: { person: { times: 30, seconds: 600 }, address: { times: 120, seconds: 600 } },
  /** The page after the payment, which reloads by itself. */
  return: { person: { times: 60, seconds: 600 }, address: { times: 240, seconds: 600 } },
} satisfies Record<string, { person: Limit; address: Limit }>

/** Counts one attempt. False means that this person or address has to wait. */
export async function mayTry(
  db: SupabaseClient<Database>, action: keyof typeof limits, personId: string, address: string | null,
): Promise<boolean> {
  const count = async (kind: 'person' | 'address', who: string) => {
    const { times, seconds } = limits[action][kind]
    const { data } = await db
      .rpc('count_attempt', { p_key: `${action} ${kind} ${who}`, p_limit: times, p_seconds: seconds })
      .throwOnError()
    return data
  }
  return await count('person', personId) && (address === null || count('address', address))
}

/** The address of the visitor. The last one in the list was written by the closest server, the others can be invented. */
export function addressOf(forwarded: string | null): string | null {
  const address = forwarded?.split(',').at(-1)?.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '')
  if (!address || !/^[\da-f:.]{2,45}$/.test(address)) return null
  if (!address.includes(':')) return address
  // One IPv6 connection owns a whole network of addresses, so its first half is what counts.
  const [start = '', end] = address.split('::')
  const left = start.split(':').filter(Boolean)
  const right = end?.split(':').filter(Boolean) ?? []
  const zeros = end === undefined ? [] : Array<string>(Math.max(8 - left.length - right.length, 0)).fill('0')
  return `${[...left, ...zeros, ...right].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':')}::`
}
