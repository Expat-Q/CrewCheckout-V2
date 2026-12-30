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
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const port = process.argv[2] || '3000'
assert(/^\d{1,5}$/.test(port) && Number(port) <= 65535)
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
        assert.equal(t.operations.length, k === m ? 2 : 3)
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
    await admin.goto(url + '/sandbox#create')
    await admin.locator('input[name=seller]').fill('Courtyard Live')
    await admin.locator('input[name=title]').fill('Courtyard Sessions')
    await admin.locator('input[name=total]').fill(total)

    await click(admin, 'Connect & review')
    await click(admin, 'Verify & create order')
    await click(admin, 'Share checkout link')
    const leaderLink = await admin.locator('dialog .inviteURL').innerText()
    await click(admin, 'Close')
    const leader = await open(1080)
    await leader.goto(leaderLink)
    const buyers = []
    await click(leader, 'Split with friends')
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
    await admin.getByText('Refunded in full', { exact: true }).first().waitFor()
    assert.equal(hashes.size, 3)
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
      [sale, partial, final].map(async (hash, i) => {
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
          expected[i],
        )
      }),
    )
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
    console.error(e.name, e.message.split('\n')[0].slice(0, 140))
    process.exitCode = 1
  } finally {
    await browser.close()
  }
}
await live()
