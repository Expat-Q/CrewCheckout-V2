// Testnet-only validation spike. No transport, secret input or persistence.
import { Keypair, Networks, StrKey, Transaction, TransactionBuilder } from '@stellar/stellar-sdk'

function check(condition, message) {
  if (!condition) throw new Error(message)
}

export function units(value) {
  check(typeof value === 'string' && /^(0|[1-9]\d{0,11})(\.\d{1,7})?$/.test(value), 'Invalid decimal')
  const [whole, fraction = ''] = value.split('.')
  const n = BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, '0'))
  check(n > 0n && n <= 9223372036854775807n, 'Amount out of range')
  return n
}

// Caller must fetch a fresh TESTNET Horizon record independently.
export function checkSignerAccount(address, account) {
  const [master] = account.signers
  const { low_threshold: low, med_threshold: medium } = account.thresholds
  check(StrKey.isValidEd25519PublicKey(address) && account.account_id === address &&
    account.signers.length === 1 && master.type === 'ed25519_public_key' &&
    master.key === address && [master.weight, low, medium].every(x => Number.isInteger(x) && x >= 0 && x <= 255) &&
    master.weight >= Math.max(1, low, medium), 'Unsupported signer policy')
}

const digest = tx => Buffer.from(tx.hash()).toString('hex')
function parse(xdr, networkPassphrase = Networks.TESTNET) {
  check(typeof xdr === 'string' && xdr.length <= 12288, 'Invalid envelope size')
  const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase)
  check(tx instanceof Transaction && tx.toEnvelope().type === 'envelopeTypeTx' &&
    tx.toXDR() === xdr, 'Expected canonical v1 XDR')
  return tx
}

function inspect(unsignedXdr, networkPassphrase = Networks.TESTNET) {
  const tx = parse(unsignedXdr, networkPassphrase)
  const ops = tx.operations
  check(!tx.signatures.length && ops.length >= 1 && ops.length <= 15, 'Expected unsigned group transaction')
  check(tx.tx.ext.type === 'v0' && tx.tx.cond.type === 'precondTime' &&
    tx.memo.type === 'none' && tx.timeBounds.minTime === '0', 'Unsupported memo or preconditions')
  const now = BigInt(Math.floor(Date.now() / 1000))
  const end = BigInt(tx.timeBounds.maxTime)
  check(end > now && end <= now + 300n, 'Expired or invalid time window')
  check(BigInt(tx.sequence) > 0n && BigInt(tx.fee) > 0n, 'Invalid sequence or fee')
  const sources = ops.map(op => op.source)
  // Legs for the same payer must be contiguous. One signature covers all of them.
  const payers = sources.filter((source,i) => source !== sources[i-1])
  check(tx.source === sources[0] && payers.length <= 5 && new Set(payers).size === payers.length &&
    sources.every(a => a && StrKey.isValidEd25519PublicKey(a)), 'Expected independent explicit sources')
  const merchant = ops[0].destination
  check(merchant && StrKey.isValidEd25519PublicKey(merchant) &&
    !sources.includes(merchant), 'Invalid merchant')
  let asset
  let total = 0n
  const shares = ops.map(op => {
    check(op.destination === merchant, 'Inconsistent merchant')
    const direct = op.type === 'payment'
    const validPath =
      op.type === 'pathPaymentStrictReceive' &&
      (op.sendAsset.isNative() ? op.path.length === 0 : op.path.length <= 5)
    check(direct || validPath, 'Unsupported operation or route')
    const dest = direct ? op.asset : op.destAsset
    check(!dest.isNative() && !sources.includes(dest.issuer) && merchant !== dest.issuer,
      'Invalid settlement asset or issuer')
    asset ??= dest.toString()
    check(asset === dest.toString(), 'Inconsistent settlement asset')
    const amount = units(direct ? op.amount : op.destAmount)
    total += amount
    return {
      address: op.source,
      path: direct ? [] : op.path.map(a => a.toString()),
      amount,
      sendAsset: direct
        ? asset
        : op.sendAsset.isNative()
          ? 'native'
          : op.sendAsset.toString(),
      sendMax: direct ? amount : units(op.sendMax),
    }
  })
  for (const address of payers) {
    const group = shares.filter(s => s.address === address)
    check(group.length <= 3 && new Set(group.map(s => s.sendAsset)).size === group.length,
      'Duplicate asset or too many operations for one payer')
  }
  return { tx, merchant, asset, total, shares, payers }
}

// Call BEFORE freeze/signing with independently authenticated, ordered commitments.
// Asset identifiers use "CODE:G..." or "native". Fee is total stroops.
export function review(unsignedXdr, intent) {
  const network = intent.network
  check(
    network === Networks.TESTNET || network === Networks.PUBLIC,
    'Invoice mismatch',
  )
  const { tx, merchant, asset, total, shares, payers } = inspect(unsignedXdr, network)
  check(intent.merchant === merchant && intent.asset === asset &&
    units(intent.total) === total && intent.sequence === tx.sequence && intent.fee === tx.fee &&
    intent.maxTime === tx.timeBounds.maxTime && Array.isArray(intent.shares) &&
    intent.shares.length === shares.length, 'Invoice mismatch')
  if (intent.payers) {
    check(intent.payers.length === payers.length && intent.payers.every((p, i) =>
      p.address === payers[i] && units(p.amount) === shares.reduce((sum, leg) =>
        sum + (leg.address === p.address ? leg.amount : 0n), 0n)), 'Payer mismatch')
  } else check(payers.length === shares.length, 'Unexpected multi-asset payment')
  for (const [i, actual] of shares.entries()) {
    const agreed = intent.shares[i]
    check(agreed.address === actual.address && agreed.sendAsset === actual.sendAsset &&
      JSON.stringify(agreed.path ?? []) === JSON.stringify(actual.path) &&
      units(agreed.amount) === actual.amount && units(agreed.sendMax) === actual.sendMax,
      'Contribution mismatch')
  }
  return digest(tx)
}

// Use a trusted stored digest from review(), never one supplied in the wallet reply.
export function combine(
  unsignedXdr,
  expectedHashHex,
  signedByAddress,
  networkPassphrase = Networks.TESTNET,
) {
  const { tx, payers } = inspect(unsignedXdr, networkPassphrase)
  check(digest(tx) === expectedHashHex, 'Frozen hash mismatch')
  check(signedByAddress && Object.getPrototypeOf(signedByAddress) === Object.prototype &&
    Object.keys(signedByAddress).length === payers.length, 'Wrong signer count')
  for (const address of payers) {
    check(Object.hasOwn(signedByAddress, address), 'Missing signer')
    const sig = verifyOne(
      tx,
      expectedHashHex,
      address,
      signedByAddress[address],
      networkPassphrase,
    )
    tx.signatures.push(sig)
  }
  return tx.toXDR()
}

function verifyOne(
  tx,
  expectedHashHex,
  address,
  signedXdr,
  networkPassphrase = Networks.TESTNET,
) {
  const reply = parse(signedXdr, networkPassphrase)
  check(digest(reply) === expectedHashHex && reply.signatures.length === 1,
    'Changed body or wrong signature count')
  const key = Keypair.fromPublicKey(address)
  const [sig] = reply.signatures
  check(Buffer.from(key.signatureHint()).equals(Buffer.from(sig.hint.value)) &&
    sig.signature.value.length === 64 && key.verify(tx.hash(), sig.signature.value),
    'Invalid signature')
  return sig
}

export function verifyReply(
  unsignedXdr,
  expectedHashHex,
  address,
  signedXdr,
  networkPassphrase = Networks.TESTNET,
) {
  const { tx, shares } = inspect(unsignedXdr, networkPassphrase)
  check(digest(tx) === expectedHashHex && shares.some(s => s.address === address),
    'Frozen hash or signer mismatch')
  verifyOne(tx, expectedHashHex, address, signedXdr, networkPassphrase)
  return true
}
