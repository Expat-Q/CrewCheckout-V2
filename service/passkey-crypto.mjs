// Deterministic Ed25519 seed derivation from WebAuthn PRF 32-byte output.
// Runs identically in browser Web Crypto and Node 22+ Web Crypto.
import { Keypair } from '@stellar/stellar-sdk/base'

export const PASSKEY_PRF_SALT = new TextEncoder().encode(
  'crewcheckout-stellar-passkey-v1',
)
const HKDF_INFO = new TextEncoder().encode('crewcheckout/ed25519/v1')

export async function deriveStellarSeedFromPrf(prfBytes) {
  const bytes =
    prfBytes instanceof Uint8Array ? prfBytes : new Uint8Array(prfBytes)
  if (bytes.byteLength < 16)
    throw new Error('Passkey PRF output is too short.')
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    bytes,
    'HKDF',
    false,
    ['deriveBits'],
  )
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: PASSKEY_PRF_SALT,
      info: HKDF_INFO,
    },
    keyMaterial,
    256,
  )
  return new Uint8Array(bits)
}

export async function deriveKeypairFromPrf(prfBytes) {
  const seed = await deriveStellarSeedFromPrf(prfBytes)
  return Keypair.fromRawEd25519Seed(Buffer.from(seed))
}
