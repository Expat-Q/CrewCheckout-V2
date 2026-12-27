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
  const count = Number(process.env.CREW_PAYERS || 2)
  assert(Number.isInteger(count) && count >= 1 && count <= 5)
  const solo = count === 1,
    organizer = solo || process.env.CREW_ORGANIZER === '1'
  const names = ['Ada', 'Tobi', 'Amara', 'Jay', 'Zainab'].slice(0, count)
  const total = String(4 + (count - 1) * 6)

  const metadata = await (
    await fetch(endpoint, { signal: AbortSignal.timeout(16000) })
  ).json()
  assert.equal(metadata.network_passphrase, Networks.TESTNET)
  const hashes = new Set()
  const [a, b, m] = Array.from({ length: 3 }, () => Keypair.random())
  const keys = names.map((_, i) =>
    i === 0 ? a : i === 1 ? b : Keypair.random(),
  )
  const accounts = keys.map((k) => k.publicKey())
  const A = accounts[0],
    M = m.publicKey()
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
  for (const destination of [...accounts.slice(1), M])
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
    const p = await browser.newPage({
      httpCredentials: process.env.CREW_PILOT_PASSWORD
        ? {
            username: 'crew',
            password: process.env.CREW_PILOT_PASSWORD,
            origin: url,
          }
        : undefined,
      viewport: { width: w, height: 920 },
    })
    pages.push(p)
    p.setDefaultTimeout(37000)
    p.on('pageerror', (e) => console.log(e.message))
    if (k) {
      await p.exposeFunction('signTest', (raw) => {
        const t = TransactionBuilder.fromXDR(raw, networkPassphrase)
        assert.equal(t.operations.length, count)
        assert(t.operations.every((o) => o.destination === M))
        assert.equal(t.source, A)
        assert.equal(t.operations[0].amount, '4.0000000')
        for (const op of t.operations.slice(1))
          assert.equal(op.destAmount, '6.0000000')
        for (const op of t.operations.slice(1))
          assert.equal(op.sendMax, '4.0000000')
        assert.equal(t.fee, String(count * 100))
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
    await admin.goto(url + '/sandbox#create')
    await admin.locator('input[name=seller]').fill('Courtyard Live')
    await admin.locator('input[name=title]').fill('Courtyard Sessions')
    const reference = solo
      ? await admin.locator('input[name=reference]').inputValue()
      : 'CS-' + Date.now()
    await admin.locator('input[name=total]').fill(total)
    const details = admin.locator('details.sellerExtras')
    assert.equal(await details.evaluate((d) => d.open), false)
    assert.match(
      await admin.locator('input[name=reference]').inputValue(),
      /^CC-[A-F0-9]{12}$/,
    )
    if (!solo) {
      await details.locator('summary').click()
      await admin.locator('input[name=reference]').fill(reference)
      for (const [field, value] of Object.entries({
        eventDate: new Date(Date.now() + 86400000 * 7)
          .toISOString()
          .slice(0, 10),
        quantity: '2',
        delivery: 'Email after payment',
        support: 'help@example.com',
        policy: 'Manual refunds on cancellation',
      }))
        await admin.locator('[name=' + field + ']').fill(value)
    }
    await click(admin, 'Connect & review')
    await click(admin, 'Verify & create order')
    await click(admin, 'Share checkout link')
    const leaderLink = await admin.locator('dialog .inviteURL').innerText()
    await click(admin, 'Close')
    const locked = await open(390, m)
    await locked.goto(admin.url())
    await click(locked, 'Unlock with seller wallet')
    await locked.getByText('Share checkout link', { exact: true }).waitFor()
    await locked.close()
    console.log('Seller verification and fresh profile unlock passed')
    const leader = await open(390, organizer ? a : undefined)
    await leader.goto(leaderLink)
    const buyers = []
    if (solo) {
      buyers.push(leader)
      await click(leader, 'Pay in full')
      await click(leader, 'Connect wallet to join')
      await leader.getByLabel('I agree to pay the network fee').check()
      await click(leader, 'Join checkout')
      await click(leader, 'Review payment')
    } else {
      await click(leader, 'Split with friends')
      for (let i = 2; i < count; i++) await click(leader, 'Add participant')
      await click(leader, 'Custom')
      for (const [i, name] of names.entries()) {
        await leader
          .getByLabel('Participant ' + (i + 1), { exact: true })
          .fill(name)
        await leader
          .getByLabel('Share ' + (i + 1) + ' in USDC')
          .fill(i ? '6' : '4')
      }
      if (organizer)
        await leader.getByLabel('Your role in this order').selectOption('0')
      await click(leader, 'Create private invites')
      const invitations = []
      for (const [i, name] of names.entries()) {
        if (organizer && i === 0) continue
        await click(leader, 'Invite ' + name)
        invitations[i] = await leader.locator('dialog .inviteURL').innerText()
        await click(leader, 'Close')
      }

      for (const [i, name] of names.entries()) {
        let p = leader
        if (organizer && i === 0) await click(leader, 'Pay my share · Ada')
        else {
          const link = invitations[i]
          p = await open(i ? 390 : 1200, keys[i])
          await p.goto(link)
        }
        buyers.push(p)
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
          .filter({ hasText: /Waiting for the group/ })
          .waitFor()
        assert.equal(
          await p.getByRole('button', { name: 'Start signing' }).count(),
          0,
        )
        console.log('Wallet proof accepted for', name)
      }
      await click(leader, 'Start signing')
      if (organizer) {
        assert.equal(leader.url(), leaderLink)
        await leader.getByRole('button', { name: 'Sign with Varial' }).waitFor()
        console.log('Started signing directly from the paying leader screen')
      }
    }
    for (const p of buyers) await click(p, 'Sign with Varial')
    await admin
      .getByRole('heading', { name: 'Payment received' })
      .waitFor({ timeout: 65000 })
    assert.equal(await balance(), total + '.0000000')
    console.log('Merchant received exactly ' + total + ' test USDC.')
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
    assert.equal(records.length, count)
    for (const [i, op] of records.entries()) {
      assert.equal(op.from, accounts[i])
      assert.equal(op.to, M)
      assert.equal(op.asset_issuer, usd.issuer)
      assert.equal(op.asset_code, 'USDC')
      assert.equal(op.amount, i ? '6.0000000' : '4.0000000')
    }
    for (const rec of records.slice(1)) {
      assert.equal(rec.source_asset_type, 'native')
      assert(Number(rec.source_amount) > 0 && Number(rec.source_amount) <= 4)
    }
    console.log(
      'Verified transfer',
      hash,
      settlement.ledger,
      records[1]?.source_amount,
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
    console.log('All personal receipts verified.')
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
    if (organizer) {
      for (const page of [leader, await open(390, a)]) {
        if (page === leader) await page.reload()
        else await page.goto(leaderLink)
        await click(page, 'Verify wallet for my receipt')
        await page.getByText(/You paid 4/).waitFor()
        const downloaded = page.waitForEvent('download')
        await click(page, 'Download receipt')
        const d = await downloaded
        assert(
          (
            await (
              await import('node:fs/promises')
            ).readFile(await d.path(), 'utf8')
          ).includes('Your contribution · 4 USDC'),
        )
      }
      const wrong = await open(390, m)
      await wrong.goto(leaderLink)
      await click(wrong, 'Verify wallet for my receipt')
      await wrong.getByText(/This wallet did not pay/).waitFor()
      console.log(
        'Private receipt verified after reload and fresh login. Non-payer denied.',
      )
    }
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
          usdcAfter: total + '.0000000',
          feeStroops: settlement.fee_charged,
          firstShareUSDC: '4',
          otherSharesUSDC: records.slice(1).map((r) => r.amount),
          secondSpentXLM: records[1]?.source_amount,
          limitXLM: '4',
          receipts: count,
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
