// Test-only browser transport. The three SDK keypairs exist in this process only.
// No installed extension or saved browser profile is used. Only for a trusted local testnet build.
import {
  Asset,
  Networks,
  Keypair,
  Account,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { createCrewCheckout } from '../public/sdk/crewcheckout.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const port = process.argv[2] || '3000'
assert(/^\d{1,5}$/.test(port) && Number(port) <= 65535)
const mode = process.argv[3] || 'merchant'
assert(
  [
    'merchant',
    'personal',
    'collection',
    'ticket',
    'ticket-solo',
    'sdk',
  ].includes(mode),
)
const sdk = mode === 'sdk'
const personal = ['personal', 'collection'].includes(mode)
const solo = mode === 'ticket-solo'
const ticket = mode === 'ticket' || solo
const executablePath = process.env.CHROME_PATH
assert(
  executablePath,
  'Set CHROME_PATH to the local Chrome or Chromium executable.',
)
const endpoint = 'https://horizon-testnet.stellar.org'

const usd = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
const networkPassphrase = Networks.TESTNET
const digest = (t) => Buffer.from(t.hash()).toString('hex')
async function live() {
  const names = ['Ada', 'Tobi'],
    total = '10'
  const hashes = new Set()
  const [a, b, m] = Array.from({ length: 3 }, () => Keypair.random())
  const keys = [a, b],
    M = m.publicKey(),
    A = a.publicKey()
  const metadata = await (await fetch(endpoint)).json()
  assert.equal(metadata.network_passphrase, Networks.TESTNET)
  assert((await fetch('https://friendbot.stellar.org/?addr=' + A)).ok)
  const account = async (address) =>
    (await fetch(endpoint + '/accounts/' + address)).json()
  const seed = new TransactionBuilder(
    new Account(A, (await account(A)).sequence),
    { fee: '100', networkPassphrase },
  )
  for (const destination of [b.publicKey(), M])
    seed.addOperation(
      Operation.createAccount({ destination, startingBalance: '90' }),
    )
  for (const source of [A, b.publicKey(), M])
    seed.addOperation(Operation.changeTrust({ source, asset: usd }))
  seed.addOperation(
    Operation.pathPaymentStrictReceive({
      destination: A,
      destAsset: usd,
      destAmount: '2',
      sendAsset: Asset.native(),
      sendMax: '100',
      path: [],
    }),
  )
  const tx = seed.setTimeout(120).build()
  tx.sign(a, b, m)
  const receipt = await (
    await fetch(endpoint + '/transactions', {
      method: 'POST',
      body: new URLSearchParams({ tx: tx.toXDR() }),
    })
  ).json()
  assert.equal(receipt.successful, true)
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
    p.setDefaultTimeout(65000)
    p.on('response', async (r) => {
      if (r.status() >= 400)
        console.log(
          r.status(),
          r.url().split('?')[0],
          (await r.text().catch(() => '')).slice(0, 170),
        )
    })
    p.on('pageerror', (e) => console.log(e.message))
    if (k) {
      await p.exposeFunction('signTest', (raw) => {
        const t = TransactionBuilder.fromXDR(raw, networkPassphrase)

        assert(
          t.operations.every((op) => (op.asset || op.destAsset).equals(usd)),
        )
        assert.equal(t.source, k === m ? M : A)
        assert(
          t.operations.every((o) =>
            k === m
              ? keys.some((w) => w.publicKey() === o.destination)
              : o.destination === M,
          ),
        )
        assert.equal(t.operations.length, k === m ? 2 : solo ? 1 : 3)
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
  const click = (p, name) => (
    console.log('click', name),
    p.getByRole('button', { name, exact: true }).first().click()
  )
  try {
    const admin = await open(1360, m)
    const buyers = []
    let leader
    let client
    const reference = 'SDK-' + Date.now()
    if (sdk) {
      await admin.goto(url + '/developers')
      await admin.getByRole('link', { name: /Manage API key/ }).click()
      await click(admin, 'Connect wallet')
      await click(admin, 'Connect Varial wallet')
      await click(admin, 'Generate 7-day key')
      await click(admin, 'Verify with wallet')
      const apiKey = await admin
        .getByLabel('Testnet API key', { exact: true })
        .inputValue()
      client = createCrewCheckout({ apiKey, origin: url })
      const order = {
        reference,
        title: 'Courtyard Sessions',
        seller: 'Courtyard Live',
        total,
      }
      const created = await client.createCheckout(order)
      assert.equal(created.canFulfill, false)
      assert.equal(created.merchant, M)
      assert.equal((await client.createCheckout(order)).id, created.id)
      await assert.rejects(
        client.createCheckout({ ...order, total: '8' }),
        (e) => e.status === 409,
      )
      leader = await open(390)
      await leader.goto(created.url)
      await click(leader, 'Split with friends')
    } else if (ticket) {
      await admin.goto(url + '/sandbox#tickets')
      await click(admin, 'Connect wallet')
      await click(admin, 'Connect Varial wallet')
      for (const [field, value] of Object.entries({
        seller: 'Courtyard Live',
        title: 'Courtyard Sessions',
        venue: 'Lagos',
        eventTime: '19:00',
        support: 'test@example.org',
        eventDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        name0: 'Regular',
        price0: total,
        capacity0: '1',
      }))
        await admin.locator('input[name=' + field + ']').fill(value)
      await admin.locator('select[name=timeZone]').selectOption('Africa/Lagos')
      await click(admin, 'Publish event')
      const link = await admin.getByLabel('Public event link').inputValue()
      leader = await open(390, a)
      await leader.goto(link)
      await click(leader, 'Connect wallet')
      await click(leader, 'Connect Varial wallet')
      await click(leader, 'Hold ticket')
      await click(leader, solo ? 'Pay in full' : 'Split with friends')
    } else if (personal) {
      leader = mode === 'collection' ? admin : await open(1080, a)
      await leader.goto(url + '/sandbox#split')
      await click(leader, 'Connect wallet')
      await click(leader, 'Connect Varial wallet')
      if (mode === 'collection') await click(leader, 'Collect contributions')
      else await leader.getByLabel('Receiving wallet', { exact: true }).fill(M)
      await leader.getByLabel('What’s it for?').fill('Friends dinner')
      await leader.getByPlaceholder('0.00').fill(total)
      await click(leader, 'Continue to split')
    } else {
      await admin.goto(url + '/sandbox#create')
      await admin.locator('input[name=seller]').fill('Courtyard Live')
      await admin.locator('input[name=title]').fill('Courtyard Sessions')
      await admin.locator('input[name=total]').fill(total)

      await click(admin, 'Connect & review')
      await click(admin, 'Verify & create order')
      await click(admin, 'Share checkout link')
      const leaderLink = await admin.locator('dialog .inviteURL').innerText()
      await click(admin, 'Close')
      leader = await open(1080)
      await leader.goto(leaderLink)
      await click(leader, 'Split with friends')
    }
    if (solo) {
      await click(leader, 'Pay in XLM')
      await leader.getByLabel('Maximum spend in XLM').fill('100')
      await leader.getByLabel(/I agree to pay the network fee/).check()
      await click(leader, 'Join · Pay in XLM')
      await click(leader, 'Review payment')
      await click(leader, 'Sign with Varial')
    } else {
      for (const [i, name] of names.entries())
        await leader
          .getByLabel('Participant ' + (i + 1), { exact: true })
          .fill(name)
      await click(leader, 'Create private invites')
      for (const [i, name] of names.entries()) {
        await click(leader, 'Invite ' + name)
        const link = await leader.locator('dialog .inviteURL').innerText()
        await click(leader, 'Close')
        const p = await open(390, keys[i])
        buyers.push(p)
        await p.goto(link)
        await click(p, 'Connect wallet to pay in USDC')
        if (!i) {
          await click(p, 'Combine assets')
          await click(p, 'Calculate combination')
          await p.getByLabel(/I agree to pay the network fee/).check()
          await click(p, 'Join with combined assets')
        } else {
          await click(p, 'Pay in XLM')
          await p.getByLabel('Maximum spend in XLM').fill('30')
          await click(p, 'Join · Pay in XLM')
        }
        await p
          .getByText(/Joined ·/)
          .first()
          .waitFor()
      }
      await click(leader, 'Start signing')
      for (const p of buyers) await click(p, 'Sign with Varial')
    }
    if (personal || ticket || sdk) {
      for (const page of [leader, ...buyers]) {
        await page
          .getByRole('heading', { name: 'Payment confirmed', exact: true })
          .first()
          .waitFor()
        assert.equal(
          await page.getByText('Start refund', { exact: true }).count(),
          0,
        )
      }
      assert.equal(hashes.size, 1)
    } else {
      await click(admin, 'Start refund')
      await admin.getByLabel('Refund total in test USDC').fill('2')
      await click(admin, 'Review refund')
      await click(admin, 'Approve refund · 2.00 USDC')
      await admin
        .getByText('Partially refunded', { exact: true })
        .first()
        .waitFor()
      await click(admin, 'Start refund')
      await click(admin, 'Review refund')
      await click(admin, 'Approve refund · 8.00 USDC')
      await admin
        .getByText('Refunded in full', { exact: true })
        .first()
        .waitFor()
      assert.equal(hashes.size, 3)
    }
    const [sale, partial, final] = [...hashes]
    const expected = [
      [
        [A, M, '2.0000000'],
        [A, M, '3.0000000'],
        [b.publicKey(), M, '5.0000000'],
      ],
      [
        [M, A, '1.0000000'],
        [M, b.publicKey(), '1.0000000'],
      ],
      [
        [M, A, '4.0000000'],
        [M, b.publicKey(), '4.0000000'],
      ],
    ]
    await Promise.all(
      [...hashes].map(async (hash, i) => {
        const { records } = (
          await (
            await fetch(endpoint + '/transactions/' + hash + '/operations')
          ).json()
        )._embedded
        assert(
          records.every(
            (op) =>
              op.transaction_successful &&
              op.asset_code === 'USDC' &&
              op.asset_issuer === usd.issuer,
          ),
        )
        assert.deepEqual(
          records.map((op) => [op.from, op.to, op.amount]),
          solo ? [[A, M, '10.0000000']] : expected[i],
        )
      }),
    )
    if (personal || ticket || sdk) {
      await leader.reload()
      await leader
        .getByRole('heading', { name: 'Payment confirmed', exact: true })
        .first()
        .waitFor()
      if (ticket) {
        const link = await admin.getByLabel('Public event link').inputValue()
        await leader.goto(link)
        await click(leader, 'Connect to find my tickets')
        await click(leader, 'Connect Varial wallet')
        await click(leader, 'Find my tickets')
        await leader
          .getByRole('link', { name: /Open private checkout/ })
          .click()
        const admission = await leader.getByTestId('admission').innerText()
        assert.equal(admission.length, 12)
        const ref = await leader
          .getByText(/^tk-[a-f0-9]{24}-[0-9-]+$/)
          .first()
          .innerText()
        if (solo) {
          await admin.getByRole('link', { name: 'Check in guests' }).click()
          await admin.getByLabel('Ticket reference').fill(ref.trim())
          await click(admin, 'Find ticket')
          await admin.getByLabel('Admission code').fill('invalid-code')
          await click(admin, 'Check in ticket')
          await admin.getByText(/Incorrect admission code/).waitFor()
          await admin.getByLabel('Admission code').fill(admission)
          await click(admin, 'Check in ticket')
          await admin
            .getByText(/Checked in · Admit one/)
            .first()
            .waitFor()
          await click(admin, 'Next ticket')
          await admin.getByLabel('Ticket reference').fill(ref.trim())
          await click(admin, 'Find ticket')
          await admin.getByText(/Already checked in/).waitFor()
        } else {
          await admin.getByRole('link', { name: 'Open payments' }).click()
          await admin
            .getByRole('link', { name: 'View event' })
            .first()
            .waitFor()
          assert.equal(
            await admin.getByRole('button', { name: 'Duplicate' }).count(),
            0,
          )
          await click(admin, 'Receipt & refunds')
          await click(admin, 'Check in ticket')
          await admin.getByLabel('Admission code').fill(admission)
          await click(admin, 'Confirm check-in')
          await admin
            .getByText('Checked in', { exact: false })
            .first()
            .waitFor()
        }
        await leader.reload()
        await leader.getByText('Checked in', { exact: false }).first().waitFor()
        assert.equal(await leader.getByTestId('admission').count(), 0)
      }
      if (mode === 'personal') {
        await leader.goto(url + '/sandbox#split')
        await click(leader, 'Connect wallet')
        await click(leader, 'Connect Varial wallet')
        await leader.getByLabel('Receiving wallet', { exact: true }).fill(M)
        await leader.getByLabel('What’s it for?').fill('Cancelled dinner')
        await leader.getByPlaceholder('0.00').fill(total)
        await click(leader, 'Continue to split')
        await leader.waitForURL(/#lead\//)
        await leader.goto(url + '/sandbox#splits')
        await click(leader, 'Verify and view splits')
        await click(leader, 'Cancel split')
        await click(leader, 'Stop collecting')
        await leader.getByText('Cancelled', { exact: true }).waitFor()
        assert.equal(hashes.size, 1)
      }
      if (sdk) {
        const result = await client.getPayment(reference)
        assert.equal(result.hash, sale)
        assert.equal(result.canFulfill, true)
        assert.equal(result.total, total)
        assert.equal(result.url, undefined)
        await click(admin, 'Hide key')
        await click(admin, 'Revoke current key')
        await click(admin, 'Verify with wallet')
        await admin.getByText(/Access revoked/).waitFor()
        await assert.rejects(
          client.getPayment(reference),
          (e) => e.status === 401,
        )
      }
      console.log(mode, 'checkout and receipt verified', sale)
      return
    }
    await admin.reload()
    await admin.getByText('Refunded in full', { exact: true }).first().waitFor()
    assert.equal(
      await admin.getByText('Start refund', { exact: true }).count(),
      0,
    )
    console.log(
      'Combined checkout and both refunds verified',
      sale,
      partial,
      final,
    )
  } catch (e) {
    console.error(
      e.stack
        ?.split('\n')
        .filter((l) => l.includes('combined-testnet'))
        .slice(-2),
      e.name,
      e.message.split('\n')[0].slice(0, 140),
    )
    process.exitCode = 1
  } finally {
    await browser.close()
  }
}
await live()
