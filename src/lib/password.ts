const lines = ['012345678901234567890', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const rows = [...lines, ...lines.map((line) => [...line].reverse().join(''))]
const words = ['password', 'passwort', 'qwertz', 'spotly', 'welcome', 'letmein', 'iloveyou', 'admin', 'login', 'secret', 'heslo', 'parol']

/** Neighbours on the keyboard or in the alphabet, at least four of them. */
function withoutRows(text: string): string {
  let rest = ''
  for (let at = 0; at < text.length;) {
    let length = 1
    while (at + length < text.length && rows.some((row) => row.includes(text.slice(at, at + length + 1)))) length += 1
    if (length < 4) rest += text.slice(at, at + length)
    at += length
  }
  return rest
}

/** A password that is long enough, but among the first that others would try. */
export function isEasyToGuess(password: string, email: string): boolean {
  const own = (email.split('@')[0] ?? '').toLowerCase().split(/[^\p{L}\d]+/u).filter((part) => part.length >= 4)
  let text = password.toLowerCase()
  for (const word of [...words, ...own]) text = text.replaceAll(word, '')
  return new Set(withoutRows(text)).size < 6
}
