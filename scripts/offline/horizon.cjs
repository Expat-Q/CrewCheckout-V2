const original = fetch
global.fetch = async (input, ...args) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  if (url.hostname === '127.0.0.1') return original(input, ...args)
  if (url.hostname !== 'horizon-testnet.stellar.org')
    throw Error('offline test')
  const path = url.pathname,
    key = path.split('/')[2],
    issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'
  const page = (r) => Response.json({ _embedded: { records: [r] } })
  if (path.startsWith('/accounts'))
    return Response.json({
      account_id: key,
      sequence: '1234',
      signers: [{ key, type: 'ed25519_public_key', weight: 1 }],
      thresholds: { low_threshold: 1, med_threshold: 1 },
      subentry_count: 1,
      num_sponsoring: 0,
      num_sponsored: 0,
      balances: [
        { asset_type: 'native', balance: '100', selling_liabilities: '0' },
        {
          asset_type: 'credit_alphanum4',
          asset_code: 'USDC',
          asset_issuer: issuer,
          is_authorized: true,
          limit: '1000',
          balance: '100',
          selling_liabilities: '0',
          buying_liabilities: '0',
        },
      ],
    })
  if (path.startsWith('/ledgers'))
    return page({ base_reserve_in_stroops: 5000000, base_fee_in_stroops: 100 })
  if (path.startsWith('/paths'))
    return page({
      path: [],
      source_amount: '3.0000000',
      source_asset_type: 'native',
      destination_asset_code: 'USDC',
      destination_asset_issuer: issuer,
      destination_amount: url.searchParams.get('destination_amount'),
    })
  if (path === '/transactions') {
    console.log('Simulated submission timeout')
    return new Response(null, { status: 504 })
  }
  return new Response(null, { status: 404 })
}
