import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { setTimeout as pause } from 'node:timers/promises'
const port = process.argv[2]
assert(/^\d+$/.test(port))
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  headless: true,
})
try {
  await Promise.all(
    [
      [410, 'Link no longer active'],
      [403, 'Link unavailable'],
      [401, 'Private seller workspace'],
      [429, 'Updates paused'],
      [503, 'Connection interrupted'],
    ].map(async ([status, title]) => {
      const p = await browser.newPage({ viewport: { width: 320, height: 760 } })
      p.setDefaultTimeout(8000)
      let count = 0
      await p.route('**/api/crew', (route) => {
        count++
        return route.fulfill({
          status: count > 1 ? 410 : status,
          headers: status === 429 ? { 'Retry-After': '3' } : {},
          json: { error: 'This checkout link is invalid.' },
        })
      })
      const url =
        'http://127.0.0.1:' +
        port +
        '/#' +
        (status === 401 ? 'order' : 'pay') +
        '/' +
        'a'.repeat(32) +
        '/' +
        'b'.repeat(32)
      await p.goto(url)
      await p.getByRole('heading', { name: title, exact: true }).waitFor()
      assert.equal(p.url(), url)
      await p.evaluate(() => window.dispatchEvent(new Event('focus')))
      if (status === 503) {
        await p
          .getByRole('heading', { name: 'Link no longer active' })
          .waitFor()
        assert.equal(count, 2)
      } else {
        await pause(1500)
        assert.equal(count, 1)
        if (status === 429) {
          await p
            .getByRole('heading', { name: 'Link no longer active' })
            .waitFor()
          assert.equal(count, 2)
        } else {
          await pause(3100)
          assert.equal(count, 1)
        }
      }
      console.log('Link response verified', status)
      await p.close()
    }),
  )
} finally {
  await browser.close()
}
