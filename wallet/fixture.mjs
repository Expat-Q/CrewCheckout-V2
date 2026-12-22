// Shared by the browser and local verifier. No arbitrary transaction input.
export function fixture(sdk, { a, b, merchant, issuer, expires }) {
  const addresses = [a, b, merchant, issuer]
  const now = Math.floor(Date.now()/1000)
  if (!addresses.every(x => sdk.StrKey.isValidEd25519PublicKey(x)) || new Set(addresses).size !== 4)
    throw Error('Use four distinct Stellar G addresses.')
  if (!Number.isSafeInteger(expires) || expires <= now || expires > now + 300)
    throw Error('Signing window closed or invalid. Restart the local test.')
  const asset = new sdk.Asset('CREWUSD', issuer)
  // Sequence 1 is deliberately unusable by funded Stellar testnet accounts.
  const tx = new sdk.TransactionBuilder(new sdk.Account(a, '0'), {
    networkPassphrase: sdk.Networks.TESTNET, fee: '100',
    timebounds: { minTime: 0, maxTime: expires }
  }).addOperation(sdk.Operation.payment({
    source: a, destination: merchant, asset, amount: '4'
  })).addOperation(sdk.Operation.pathPaymentStrictReceive({
    source: b, destination: merchant, sendAsset: sdk.Asset.native(),
    sendMax: '15', destAsset: asset, destAmount: '6', path: []
  })).build()
  return { unsigned: tx.toXDR(), hash: Array.from(tx.hash(), n => n.toString(16).padStart(2, '0')).join('') }
}
