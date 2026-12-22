import { sha256 } from '@noble/hashes/sha2.js'
import { hmac } from '@noble/hashes/hmac.js'
import { Buffer as Bin } from 'buffer'
export { Bin as Buffer }
function encoded(data, format) {
  if (format === 'base64url')
    return Bin.from(data)
      .toString('base64')
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  return Bin.from(data).toString(format)
}
export function randomBytes(n) {
  const b = Bin.from(crypto.getRandomValues(new Uint8Array(n)))
  return { toString: (f) => encoded(b, f) }
}
function hash(algorithm, impl) {
  if (algorithm !== 'sha256') throw Error('Unsupported algorithm')
  return {
    update: (value) => ({
      digest: (format) => encoded(impl(Bin.from(value)), format),
    }),
  }
}
export const createHash = (a) => hash(a, sha256)
export const createHmac = (a, key) =>
  hash(a, (data) => hmac(sha256, Bin.from(key), data))
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}
