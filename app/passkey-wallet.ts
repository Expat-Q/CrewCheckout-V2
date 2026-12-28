'use client'
import type { Keypair } from '@stellar/stellar-sdk/base'
import { deriveKeypairFromPrf, PASSKEY_PRF_SALT } from '../service/passkey-crypto.mjs'

const STORAGE_KEY = 'crew-passkey-v1'

type StoredPasskey = {
  credentialId: string
  publicKey: string
  label?: string
}

const IDLE_LOCK_MS = 15 * 60 * 1000
let activeKeypair: Keypair | null = null
let activePublicKey = ''
let unlockedAt = 0

function enforceIdleLock() {
  if (activeKeypair && Date.now() - unlockedAt > IDLE_LOCK_MS) {
    activeKeypair = null
    unlockedAt = 0
  }
}

function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let str = ''
  for (let i = 0; i < arr.length; i++) str += String.fromCharCode(arr[i])
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (value.length % 4)) % 4)
  const b64 = (value + pad).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(length)
  crypto.getRandomValues(new Uint8Array(buf))
  return new Uint8Array(buf)
}

export function getStoredPasskey(): StoredPasskey | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (
      raw &&
      typeof raw.credentialId === 'string' &&
      typeof raw.publicKey === 'string' &&
      /^G[A-Z2-7]{55}$/.test(raw.publicKey)
    )
      return raw as StoredPasskey
  } catch {}
  return null
}

export function isPasskeyActive(): boolean {
  return !!activeKeypair && !!activePublicKey
}

export function getActivePasskeyAddress(): string {
  return activePublicKey
}

export function clearPasskeySession(): void {
  activeKeypair = null
  activePublicKey = ''
}

export function forgetPasskey(): void {
  clearPasskeySession()
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}
  }
}

function requireWebAuthn(): void {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !window.PublicKeyCredential ||
    !navigator.credentials
  )
    throw Error(
      'Passkeys require HTTPS or localhost in a modern browser (Chrome, Edge, or Safari).',
    )
}

async function assertWithPrf(credentialId?: string): Promise<{
  id: string
  keypair: Keypair
}> {
  requireWebAuthn()
  const allowCredentials = credentialId
    ? [
        {
          type: 'public-key' as const,
          id: fromBase64Url(credentialId),
        },
      ]
    : undefined

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      timeout: 60000,
      userVerification: 'required',
      ...(allowCredentials ? { allowCredentials } : {}),
      extensions: {
        prf: {
          eval: {
            first: PASSKEY_PRF_SALT,
          },
        },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null

  if (!assertion) throw Error('Passkey sign-in was cancelled.')

  const ext = assertion.getClientExtensionResults() as {
    prf?: { results?: { first?: ArrayBuffer } }
  }
  const prfBytes = ext?.prf?.results?.first
  if (!prfBytes)
    throw Error(
      'This device or browser does not support Passkey key derivation (WebAuthn PRF). Use Chrome, Edge, or Safari on a modern device, or connect Varial.',
    )

  const keypair = await deriveKeypairFromPrf(prfBytes)
  return {
    id: toBase64Url(assertion.rawId),
    keypair,
  }
}

export async function registerPasskey(label = 'Merchant'): Promise<string> {
  requireWebAuthn()
  const userId = randomBytes(16)
  const cleanLabel = label.trim() || 'Merchant'
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'CrewCheckout' },
      user: {
        id: userId,
        name: cleanLabel + ' (CrewCheckout)',
        displayName: cleanLabel,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        residentKey: 'required',
        requireResidentKey: true,
        userVerification: 'required',
      },
      timeout: 60000,
      extensions: {
        prf: {
          eval: {
            first: PASSKEY_PRF_SALT,
          },
        },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null

  if (!credential) throw Error('Passkey creation was cancelled.')

  const credentialId = toBase64Url(credential.rawId)
  const ext = credential.getClientExtensionResults() as {
    prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } }
  }

  let keypair: Keypair
  if (ext?.prf?.results?.first) {
    keypair = await deriveKeypairFromPrf(ext.prf.results.first)
  } else {
    // Most authenticators (including Windows Hello & Safari) return PRF output on get().
    const unlocked = await assertWithPrf(credentialId)
    keypair = unlocked.keypair
  }

  const publicKey = keypair.publicKey()
  activeKeypair = keypair
  activePublicKey = publicKey
  unlockedAt = Date.now()
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ credentialId, publicKey, label: cleanLabel }),
    )
  } catch {}
  return publicKey
}

export async function unlockPasskey(useSaved = true): Promise<string> {
  const stored = useSaved ? getStoredPasskey() : null
  const { id, keypair } = await assertWithPrf(stored?.credentialId)
  const publicKey = keypair.publicKey()
  if (stored && stored.publicKey !== publicKey)
    throw Error('Unlocked passkey does not match the saved merchant wallet.')
  activeKeypair = keypair
  activePublicKey = publicKey
  unlockedAt = Date.now()
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        credentialId: id,
        publicKey,
        label: stored?.label || 'Merchant',
      }),
    )
  } catch {}
  return publicKey
}

export async function exportPasskeySecret(): Promise<string> {
  const stored = getStoredPasskey()
  const { keypair } = await assertWithPrf(stored?.credentialId)
  if (activePublicKey && keypair.publicKey() !== activePublicKey)
    throw Error('Passkey did not match the active wallet.')
  return keypair.secret()
}

export function getPasskeyWalletApi(networkPassphrase: string) {
  return {
    async isConnected() {
      enforceIdleLock()
      return { isConnected: !!activeKeypair }
    },
    async getAddress() {
      enforceIdleLock()
      return {
        address: activePublicKey,
        error: activeKeypair ? undefined : 'Passkey wallet is locked.',
      }
    },
    async requestAccess() {
      enforceIdleLock()
      if (activeKeypair && activePublicKey) return { address: activePublicKey }
      const address = await unlockPasskey()
      return { address }
    },
    async getNetwork() {
      return { networkPassphrase }
    },
    async signMessage(
      message: string,
      opts: { address: string; networkPassphrase: string },
    ) {
      enforceIdleLock()
      if (!activeKeypair || activePublicKey !== opts.address)
        return { error: 'Passkey wallet is locked or switched.' }
      unlockedAt = Date.now()
      const signedMessage = activeKeypair.signMessage(message)
      return {
        signedMessage,
        signerAddress: activePublicKey,
      }
    },
    async signTransaction(
      xdr: string,
      opts: { address: string; networkPassphrase: string },
    ) {
      enforceIdleLock()
      if (!activePublicKey || activePublicKey !== opts.address)
        return { error: 'Passkey wallet is locked or switched.' }
      try {
        // Require fresh biometric/PIN confirmation before signing any on-chain transaction.
        const stored = getStoredPasskey()
        const { keypair } = await assertWithPrf(stored?.credentialId)
        if (keypair.publicKey() !== opts.address)
          return { error: 'Passkey did not match the active wallet.' }
        activeKeypair = keypair
        unlockedAt = Date.now()
        const sdk = await import('@stellar/stellar-sdk/base')
        const tx = sdk.TransactionBuilder.fromXDR(xdr, opts.networkPassphrase)
        tx.sign(keypair)
        return {
          signedTxXdr: tx.toXDR(),
          signerAddress: activePublicKey,
        }
      } catch (e) {
        return {
          error:
            e instanceof Error
              ? e.message
              : 'Passkey approval was cancelled.',
        }
      }
    },
  }
}
