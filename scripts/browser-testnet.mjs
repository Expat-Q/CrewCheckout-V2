// Test-only browser transport. The three SDK keypairs exist in this process only.
// No installed extension or saved browser profile is used. Only for a trusted local testnet build.
import {
  Asset,
  Networks,
  Keypair,
  Horizon,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { chromium } from 'playwright-core'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
const port = process.argv[2] || '3000'
assert(/^\d{1,5}$/.test(port) && Number(port) <= 65535)
const executablePath = process.env.CHROME_PATH
assert(
  executablePath,
  'Set CHROME_PATH to the local Chrome or Chromium executable.',
)
const endpoint = 'https://horizon-testnet.stellar.org'
const h = new Horizon.Server(endpoint, { timeout: 17000 })
const usd = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
const networkPassphrase = Networks.TESTNET
const digest = (t) => Buffer.from(t.hash()).toString('hex')
async function live() {
  const metadata = await (
    await fetch(endpoint, { signal: AbortSignal.timeout(16000) })
  ).json()
  assert.equal(metadata.network_passphrase, Networks.TESTNET)
  const hashes = new Set()
  const [a, b, m] = Array.from({ length: 3 }, () => Keypair.random())
  const [A, B, M] = [a, b, m].map((k) => k.publicKey())
  const f = await fetch('https://friendbot.stellar.org/?addr=' + A, {
    signal: AbortSignal.timeout(40000),
  })
  if (!f.ok) {
    console.log('Faucet returned', f.status)
    await pause(4000)
    await h.loadAccount(A)
  }
  const seed = new TransactionBuilder(await h.loadAccount(A), {
    fee: '100',
    networkPassphrase,
  })
  for (const destination of [B, M])
    seed.addOperation(
      Operation.createAccount({ destination, startingBalance: '90' }),
    )
  for (const source of [A, M])
    seed.addOperation(Operation.changeTrust({ source, asset: usd }))
  seed.addOperation(
    Operation.pathPaymentStrictReceive({
      source: A,
      destination: A,
      destAsset: usd,
      destAmount: '4',
      sendAsset: Asset.native(),
      sendMax: '10',
      path: [],
    }),
  )
  const tx = seed.setTimeout(120).build()
  tx.sign(a, m)
  console.log('Setup hash', digest(tx))
  await h.submitTransaction(tx, { skipMemoRequiredCheck: true })
  const balance = async () =>
    (await h.loadAccount(M)).balances.find(
      (x) => x.asset_code === usd.code && x.asset_issuer === usd.issuer,
    ).balance
  const before = await balance()
  assert.equal(before, '0.0000000')

  const browser = await chromium.launch({ executablePath, headless: true })
  const url = 'http://127.0.0.1:' + port
  const pages = []
  async function open(w, k) {
    const p = await browser.newPage({ viewport: { width: w, height: 920 } })
    pages.push(p)
    p.setDefaultTimeout(37000)
    p.on('pageerror', (e) => console.log(e.message))
    if (k) {
      await p.exposeFunction('signTest', (raw) => {
        const t = TransactionBuilder.fromXDR(raw, networkPassphrase)
        assert.equal(t.operations.length, 2)
        assert(t.operations.every((o) => o.destination === M))
        assert.equal(t.source, A)
        assert.equal(t.operations[0].amount, '4.0000000')
        assert.equal(t.operations[1].destAmount, '6.0000000')
        assert.equal(t.operations[1].sendMax, '4.0000000')
        assert.equal(t.fee, '200')
        hashes.add(digest(t))
        t.sign(k)
        console.log('SDK test signer', digest(t))
        return t.toXDR()
      })
      await p.exposeFunction('signProof', (msg) => {
        assert(msg.startsWith('CrewCheckout / Stellar testnet\n' + url + '\n'))
        return Buffer.from(k.signMessage(msg)).toString('base64')
      })
      await p.addInitScript(
        ({ publicKey, networkPassphrase }) => {
          window.addEventListener('message', async ({ data }) => {
            if (data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return
            const signedTransaction = data.transactionXdr
              ? await window.signTest(data.transactionXdr)
              : undefined
            window.postMessage(
              {
                source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
                messagedId: data.messageId,
                publicKey,
                isConnected: true,
                isAllowed: true,
                signedBlob: data.blob
                  ? await window.signProof(data.blob)
                  : undefined,
                networkDetails: { network: 'TESTNET', networkPassphrase },
                signedTransaction,
                signerAddress: publicKey,
              },
              location.origin,
            )
          })
        },
        { publicKey: k.publicKey(), networkPassphrase },
      )
    }
    return p
  }
  const click = (p, name) =>
    p.getByRole('button', { name, exact: true }).click()
  try {
    const admin = await open(1360, m)
    await admin.goto(url + '/#create')
    await admin.locator('input[name=seller]').fill('Courtyard Live')
    await admin.locator('input[name=title]').fill('Courtyard Sessions')
    const reference = 'CS-' + Date.now()
    await admin.locator('input[name=reference]').fill(reference)
    await admin.locator('input[name=total]').fill('10')
    for (const [field, value] of Object.entries({
      eventDate: '2027-03-20',
      quantity: '2',
      delivery: 'Email after payment',
      support: 'help@example.com',
      policy: 'Manual refunds on cancellation',
    }))
      await admin.locator('[name=' + field + ']').fill(value)
    await click(admin, 'Connect & review')
    await click(admin, 'Verify & create order')
    await click(admin, 'Share leader link')
    const leaderLink = await admin.locator('dialog .inviteURL').innerText()
    await click(admin, 'Close')
    const locked = await open(390, m)
    await locked.goto(admin.url())
    await click(locked, 'Unlock with seller wallet')
    await locked.getByText('Share leader link', { exact: true }).waitFor()
    await locked.close()
    console.log('Seller verification and fresh profile unlock passed')
    const leader = await open(390)
    await leader.goto(leaderLink)
    await click(leader, 'Custom')
    for (const [i, name] of ['Ada', 'Tobi'].entries()) {
      await leader
        .getByLabel('Participant ' + (i + 1), { exact: true })
        .fill(name)
      await leader
        .getByLabel('Share ' + (i + 1) + ' in USDC')
        .fill(i ? '6' : '4')
    }
    await click(leader, 'Create private invites')
    const buyers = []
    for (const [i, name] of ['Ada', 'Tobi'].entries()) {
      await click(leader, 'Invite ' + name)
      const link = await leader.locator('dialog .inviteURL').innerText()
      await click(leader, 'Close')
      const p = await open(i ? 390 : 1200, i ? b : a)
      buyers.push(p)
      await p.goto(link)
      if (i) {
        await click(p, 'Pay in XLM')
        await click(p, 'Get live quote')
        await p.getByLabel('Maximum spend in XLM').fill('4')
      }
      await click(p, 'Connect wallet to join')
      if (!i) await p.getByLabel('I agree to pay the network fee').check()
      await click(p, 'Join checkout')
      await p
        .locator('.groupHeading h1')
        .filter({ hasText: 'Waiting for the group' })
        .waitFor()
      console.log('Wallet proof accepted for', name)
    }
    await click(leader, 'Start signing')
    for (const p of buyers) await click(p, 'Sign with Varial')
    await admin
      .getByRole('heading', { name: 'Payment received' })
      .waitFor({ timeout: 65000 })
    assert.equal(await balance(), '10.0000000')
    console.log('Merchant received exactly 10 test USDC.')
    assert.equal(hashes.size, 1)
    const [hash] = hashes
    const settlement = await (
      await fetch(endpoint + '/transactions/' + hash, {
        signal: AbortSignal.timeout(18000),
      })
    ).json()
    assert.equal(settlement.hash, hash)
    assert(Number.isSafeInteger(settlement.ledger))
    assert.equal(settlement.successful, true)
    const { records } = await h.operations().forTransaction(hash).call()
    assert.equal(records.length, 2)
    for (const [i, op] of records.entries()) {
      assert.equal(op.from, i ? B : A)
      assert.equal(op.to, M)
      assert.equal(op.asset_issuer, usd.issuer)
      assert.equal(op.asset_code, 'USDC')
      assert.equal(op.amount, i ? '6.0000000' : '4.0000000')
    }
    assert.equal(records[1].source_asset_type, 'native')
    assert(
      Number(records[1].source_amount) > 0 &&
        Number(records[1].source_amount) <= 4,
    )
    console.log(
      'Verified transfer',
      hash,
      settlement.ledger,
      records[1].source_amount,
    )
    for (const [i, p] of buyers.entries()) {
      const downloaded = p.waitForEvent('download')
      await click(p, 'Download receipt')
      const d = await downloaded
      const text = await (
        await import('node:fs/promises')
      ).readFile(await d.path(), 'utf8')
      assert(
        text.includes(reference) &&
          text.includes(hash) &&
          text.includes('Your contribution · ' + (i ? '6' : '4') + ' USDC'),
      )
      assert(
        text.includes('You paid · ') && text.includes(i ? ' XLM' : ' USDC'),
      )
    }
    console.log('Both personal receipts verified.')
    await click(admin, 'Mark as delivered')
    await click(admin, 'Confirm delivery')
    await admin
      .getByRole('heading', { name: 'Delivered', exact: true })
      .waitFor()
    await admin.reload()
    await admin
      .getByRole('heading', { name: 'Delivered', exact: true })
      .waitFor()
    assert.equal(
      await admin.getByText('Mark as delivered', { exact: true }).count(),
      0,
    )
    console.log('Verified delivery after reload.')
    console.log(
      'RESULT ' +
        JSON.stringify({
          network: Networks.TESTNET,
          kind: 'SDK signers in independent Chromium sessions',
          reference,
          setup: digest(tx),
          hash,
          ledger: settlement.ledger,
          createdAt: settlement.created_at,
          merchant: M,
          issuer: usd.issuer,
          usdcBefore: before,
          usdcAfter: '10.0000000',
          feeStroops: settlement.fee_charged,
          firstShareUSDC: '4',
          secondShareUSDC: '6',
          secondSpentXLM: records[1].source_amount,
          limitXLM: '4',
          receipts: 2,
          deliveryRecorded: true,
        }),
    )
  } catch (e) {
    console.log(
      'Browser smoke test stopped',
      e.name,
      e.message.split('\n')[0].slice(0, 130),
      e.stack?.split('\n').find((l) => l.includes('browser-testnet.mjs:')),
    )
    for (const p of pages)
      if (!p.isClosed())
        console.log(
          'Screen:',
          await p
            .locator('h1')
            .first()
            .textContent({ timeout: 1000 })
            .catch(() => ''),
          await p.locator('[role=alert]').allTextContents(),
        )
    process.exitCode = 1
  } finally {
    await browser.close()
  }
}
await live().catch((e) => {
  console.error(
    'Testnet setup stopped',
    e.name,
    e.response?.status || e.code || '',
    e.response?.data?.extras?.result_codes || e.message?.slice(0, 110),
  )
  process.exitCode = 1
})
