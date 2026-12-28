/** Reads the text of a request, or null when it is longer than allowed. Stops at the limit, so a huge request fills no memory. */
export async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > maxBytes) return null
  if (!request.body) return ''
  const parts: Uint8Array[] = []
  let size = 0
  // Leaving the loop early also stops the stream.
  for await (const part of request.body) {
    size += part.byteLength
    if (size > maxBytes) return null
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}
