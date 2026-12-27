// Test-only browser transport. The two SDK keypairs exist in this process only.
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

const usd = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
const networkPassphrase = Networks.TESTNET
const digest = (t) => Buffer.from(t.hash()).toString('hex')
async function live() {
  const solo = process.argv.includes('--solo')
  const direct = process.argv.includes('--direct')
  const organizer = direct || process.argv.includes('--organizer')
  const [a, b, m] = Array.from({ length: 3 }, () => Keypair.random())
  const [A, B, M] = [a, b, m].map((k) => k.publicKey())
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
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => console.log(e.message))
    if (k) {
      let omitSignature = solo && k === a
      await p.exposeFunction('signTest', (raw) => {
        const t = TransactionBuilder.fromXDR(raw, networkPassphrase)
        if (solo) {
          assert.equal(t.operations.length, 1)
          assert.equal(t.operations[0].destination, M)
          assert.equal(t.source, A)
          assert.equal(t.operations[0].amount, '10.0000000')
          assert.equal(t.fee, '100')
        } else {
          assert.equal(t.operations.length, 2)
          assert(t.operations.every((o) => o.destination === M))
          assert.equal(t.source, A)
          if (direct) {
            assert.equal(t.operations[0].destAmount, '5.0000000')
            assert.equal(t.operations[0].sendMax, '10.0000000')
            assert.equal(t.operations[1].amount, '5.0000000')
          } else {
            assert.equal(t.operations[0].amount, '4.0000000')
            assert.equal(t.operations[1].destAmount, '6.0000000')
            assert.equal(t.operations[1].sendMax, '4.0000000')
          }
          assert.equal(t.fee, '200')
        }
        if (omitSignature) {
          omitSignature = false
          return raw
        }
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
    await admin.locator('input[name=total]').fill('10')
    const details = admin.locator('details.sellerExtras')
    assert.equal(await details.evaluate((d) => d.open), false)
    assert.match(
      await admin.locator('input[name=reference]').inputValue(),
      /^CC-[A-F0-9]{12}$/,
    )
    if (!solo) {
      await details.locator('summary').click()
      await admin.locator('input[name=reference]').fill('CS-' + Date.now())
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
    if (process.argv.includes('--manage')) {
      const history = () => admin.locator('a[href="#history"]').last().click()
      await history()
      const search = admin.getByPlaceholder('Search by title or reference')
      await admin.getByRole('link', { name: 'Overview' }).click()
      await admin.getByText('Payments received').waitFor()
      await admin
        .locator('.summaryOrder')
        .filter({ hasText: 'Courtyard Sessions' })
        .first()
        .waitFor()
      await admin.getByRole('link', { name: 'View all' }).click()
      await search.fill('Courtyard')
      await click(admin, 'Share link')
      assert.equal(
        await admin.locator('dialog .inviteURL').innerText(),
        leaderLink,
      )
      await click(admin, 'Close')
      await click(admin, 'Duplicate')
      await admin.locator('[name=title]').waitFor()
      assert.equal(
        await admin.locator('[name=title]').inputValue(),
        'Courtyard Sessions',
      )
      assert.match(await admin.locator('[name=reference]').inputValue(), /^CC-/)
      await history()
      await click(admin, 'Manage order')
      await click(admin, 'Stop collecting')
      await click(admin.locator('dialog'), 'Stop collecting')
      await admin.getByRole('button', { name: 'Retry order' }).waitFor()
      await history()
      await click(admin, 'Archive')
      await click(admin, 'Archived')
      await click(admin, 'Restore')
      await click(admin, 'All')
      await click(admin, 'Review & renew')
      await click(admin, 'Retry order')
      await click(admin, 'Start new attempt')
      await click(admin, 'Share checkout link')
      assert.notEqual(
        await admin.locator('dialog .inviteURL').innerText(),
        leaderLink,
      )
      console.log(
        'Merchant search, share, duplicate, cancel, archive, restore and renewal passed',
      )
      return
    }
    const locked = await open(390, m)
    await locked.goto(admin.url())
    await click(locked, 'Unlock with seller wallet')
    await locked.getByText('Share checkout link', { exact: true }).waitFor()
    await locked.close()
    console.log('Seller verification and fresh profile unlock passed')
    const leader = await open(390, solo || organizer ? a : undefined)
    await leader.goto(leaderLink)
    if (solo) {
      await click(leader, 'Pay in full')
      await click(leader, 'Connect wallet to join')
      await leader.getByLabel('I agree to pay the network fee').check()
      await click(leader, 'Join checkout')
      await click(leader, 'Review payment')
      let submitted = 0
      leader.on('request', (req) => {
        if (
          req.url().endsWith('/api/crew') &&
          req.postDataJSON()?.action === 'sign'
        )
          submitted++
      })
      await click(leader, 'Sign with Varial')
      await leader
        .getByRole('alert')
        .filter({ hasText: /differs from the reviewed/ })
        .waitFor()
      assert.equal(submitted, 0)
      console.log('Missing signature stopped before submission')
      await click(leader, 'Sign with Varial')
    } else {
      await click(leader, 'Split with friends')
      await click(leader, 'Custom')
      for (const [i, name] of ['Ada', 'Tobi'].entries()) {
        await leader
          .getByLabel('Participant ' + (i + 1), { exact: true })
          .fill(name)
        await leader
          .getByLabel('Share ' + (i + 1) + ' in USDC')
          .fill(direct ? '5' : i ? '6' : '4')
      }
      if (organizer)
        await leader.getByLabel('Your role in this order').selectOption('0')
      await click(leader, 'Create private invites')
      await leader.getByRole('button', { name: 'Invite Tobi' }).waitFor()
      assert.equal(
        await leader.getByRole('button', { name: /Pay my share/ }).count(),
        organizer ? 1 : 0,
      )
      if (organizer) {
        assert.equal(
          await leader.getByRole('button', { name: 'Invite Ada' }).count(),
          0,
        )
        await leader.reload()
      }
      async function invitation(name) {
        await click(leader, 'Invite ' + name)
        const invitationURL = await leader
          .locator('dialog .inviteURL')
          .innerText()
        await click(leader, 'Close')
        return invitationURL
      }
      const earlyInvite = direct ? await invitation('Tobi') : ''
      const buyers = []
      for (const [i, name] of ['Ada', 'Tobi'].entries()) {
        if (organizer && !i) {
          await click(leader, 'Pay my share · Ada')
          if (direct) {
            await click(leader, 'Pay in XLM')
            await click(leader, 'Get live quote')
            const maximum = leader.getByLabel('Maximum spend in XLM')
            for (const [choice, amount] of [
              ['Exact', '3'],
              ['+1%', '3.03'],
              ['+5%', '3.15'],
            ]) {
              await click(leader, choice)
              assert.equal(Number(await maximum.inputValue()), Number(amount))
            }
            await maximum.fill('10')
          }
          await click(leader, 'Connect wallet to join')
          await leader.getByLabel('I agree to pay the network fee').check()
          await click(leader, 'Join checkout')
          await leader
            .getByRole('heading', { name: 'Waiting for the group' })
            .waitFor()
          assert.equal(leader.url(), leaderLink)
          assert.equal(
            await leader.getByRole('button', { name: 'Start signing' }).count(),
            0,
          )
          if (!direct) await click(leader, 'Back to checkout')
          continue
        }
        const link = earlyInvite || (await invitation(name))
        const p = await open(i ? 390 : 1200, i ? b : a)
        buyers.push(p)
        await p.goto(link)
        if (i && !direct) {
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
        if (!i) {
          await click(p, 'Leave or change payment')
          await click(p, 'Confirm leave')
          await p.getByLabel('I agree to pay the network fee').check()
          await click(p, 'Join checkout')
          await p
            .locator('.groupHeading h1')
            .filter({ hasText: /Waiting for the group/ })
            .waitFor()
          console.log('Verified leave and rejoin passed')
        }
        console.log('Wallet proof accepted for', name)
      }
      if (direct) {
        await leader
          .locator('.handoff')
          .getByRole('button', { name: 'Start signing' })
          .waitFor()
        assert.equal(
          await buyers[0]
            .getByRole('button', { name: 'Start signing' })
            .count(),
          0,
        )
        assert.equal(leader.url(), leaderLink)
      }
      await click(leader, 'Start signing')
      for (const p of buyers)
        await p.getByRole('button', { name: 'Sign with Varial' }).waitFor()
      if (organizer) {
        if (!direct) await click(leader, 'Sign my share · Ada')
        await click(leader, 'Sign with Varial')
        await leader
          .getByRole('heading', { name: 'Collecting signatures' })
          .waitFor()
      } else {
        const terms = await Promise.all(
          buyers.map((p) =>
            p.evaluate(async () => {
              const [, id, token] = location.hash.split('/')
              const response = await fetch('/api/crew', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, token, action: 'get' }),
              })
              const v = await response.json()
              return [v.maxTime, v.hash, v.shares[v.me].amount]
            }),
          ),
        )
        assert.equal(terms[0][0], terms[1][0])
        assert.equal(terms[0][1], terms[1][1])
        assert.deepEqual(
          terms.map((x) => x[2]),
          ['4', '6'],
        )
      }
      for (const p of buyers) await click(p, 'Sign with Varial')
    }
    await admin
      .getByRole('heading', { name: 'Checking payment' })
      .waitFor({ timeout: 11000 })
    assert.equal(
      await admin.getByText('Mark as delivered', { exact: true }).count(),
      0,
    )
    console.log('Pending. Delivery blocked.')
  } catch (e) {
    console.log('Browser smoke test stopped', e.name, e.message.slice(0, 90))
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
await live()
