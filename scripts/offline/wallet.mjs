import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { Keypair } from '@stellar/stellar-sdk'
import { POST } from '../../app/api/readiness/route.ts'
import './horizon.cjs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
const out = await build({
  stdin: {
    contents:
      'import {createRoot} from "react-dom/client";import "./app/styles.css";import Checkout from "./app/checkout";createRoot(document.getElementById("app")).render(<Checkout/>)',
    loader: 'tsx',
    resolveDir: process.cwd(),
  },
  jsx: 'automatic',
  bundle: true,
  write: false,
  outdir: 'out',
  loader: { '.webp':'dataurl', '.woff2': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
})
const get = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text
const server = createServer(async (req, res) => {
  if (req.url === '/api/readiness') {
    let body = ''
    for await (const part of req) body += part
    const response = await POST(
      new Request('http://' + req.headers.host + req.url, {
        method: 'POST',
        body,
        headers: req.headers,
      }),
    )
    res.writeHead(response.status)
    res.end(await response.text())
  } else if (req.url === '/js') {
    res.setHeader('Content-type', 'text/javascript')
    res.end(get('.js'))
  } else
    res.end(
      '<html lang="en"><head><style>' +
        get('.css') +
        '</style></head><body><div id="app"></div><script src="/js"></script></body></html>',
    )
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
})
try {
  const p = await browser.newPage({ viewport: { width: 320, height: 800 } })
  p.setDefaultTimeout(11000)
  p.on('pageerror', (err) => console.log('pageerror', err.message))
  await p.goto('http://127.0.0.1:' + server.address().port + '/#create')
  await p.getByText('Wallet setup and funding').click()
  const width = await p.evaluate(() => document.documentElement.scrollWidth)
  console.log('320 px width', width)
  assert.equal(width, 320)
  await p.getByText(/Extension unavailable/).waitFor()
  const ref = await p.locator('[name=reference]').inputValue()
  assert.match(ref, /^CC-[A-F0-9]{12}$/)
  await p.locator('[name=seller]').fill('Tester')
  await p.reload()
  await p.getByRole('button', { name: 'Restore' }).click()
  assert.equal(await p.locator('[name=seller]').inputValue(), 'Tester')
  assert.equal(await p.locator('[name=reference]').inputValue(), ref)
  assert.equal(
    await p.locator('details.sellerExtras').evaluate((d) => d.open),
    false,
  )
  await p.locator('details.sellerExtras summary').click()
  await p.locator('[name=quantity]').fill('0')
  await p.locator('details.sellerExtras summary').click()
  console.log('Missing wallet and draft recovery passed')
  await p.evaluate(
    ({ one, two }) => {
      window.net = 'other'
      window.one = one
      window.account = one
      window.two = two
      window.addEventListener('message', ({ data }) => {
        if (data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return
        window.postMessage(
          {
            source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
            messagedId: data.messageId,
            publicKey: window.account,
            isConnected: true,
            isAllowed: true,
            networkDetails: {
              network: 'TESTNET',
              networkPassphrase: window.net,
            },
            signerAddress: window.account,
          },
          location.origin,
        )
      })
    },
    { one: Keypair.random().publicKey(), two: Keypair.random().publicKey() },
  )
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await click('Connect receiving wallet')
  await p.getByRole('alert').filter({ hasText: 'Switch Varial' }).waitFor()
  await p.evaluate(() => {
    window.net = 'Test SDF Network ; September 2015'
    window.account = ''
  })
  await click('Connect Varial wallet')
  await p.getByRole('alert').filter({ hasText: 'declined' }).waitFor()
  await p.evaluate(() => (window.account = window.two))
  await click('Connect Varial wallet')
  await p.getByText(/Test USDC enabled/).waitFor()
  console.log('Wrong network, rejection and retry passed')
  for (const [key, value] of Object.entries({
    title: 'Two tix',
    total: '950',
  }))
    await p.locator('[name=' + key + ']').fill(value)
  await p.getByText(/cannot receive/).waitFor()
  await p.locator('[name=total]').fill('5')
  await p.getByText(/has room/).waitFor()
  await p.evaluate(() => {
    window.account = window.one
    window.dispatchEvent(new Event('focus'))
  })
  await p.getByText('Reconnect to continue').waitFor()
  await p.evaluate(() => (window.account = window.two))
  await click('Reconnect to continue')
  await p.getByText(/has room/).waitFor()
  console.log(
    'Changed account invalidated on focus. Reconnected with form intact.',
  )
  await click('Review order')
  await p.getByText('Enter a quantity from 1 to 999.').waitFor()
  assert.equal(
    await p.locator('details.sellerExtras').evaluate((d) => d.open),
    true,
  )
  await p.locator('[name=quantity]').fill('')
  await p.locator('[name=reference]').fill('')
  await p.locator('details.sellerExtras summary').click()
  await click('Review order')
  assert.match(await p.locator('dialog').innerText(), /CC-[A-F0-9]{12}/)
  assert.equal(await p.locator('dialog .invoiceReview dt').count(), 0)
  console.log('Optional fields, hidden validation and auto reference passed')

  await p.evaluate(
    (address) => (window.account = address),
    Keypair.random().publicKey(),
  )
  await click('Verify & create order')
  await p.getByRole('alert').filter({ hasText: 'wallet changed' }).waitFor()
  console.log(
    'Insufficient trustline capacity, recovery and wallet switching passed',
  )
} finally {
  await browser.close()
  server.close()
}
