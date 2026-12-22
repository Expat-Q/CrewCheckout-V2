import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../service/store.mjs'
import { snapshot } from '../service/snapshot.mjs'
test('Private SQLite backup recovers the original seller, booking and leader access without overwriting a prior backup', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'crew-restore-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'crew.sqlite'),
    dir = join(root, 'copy')
  const provider = { async merchantCheck() {} }
  const store = createStore(provider, file)
  const merchant = Keypair.random().publicKey(),
    reference = 'PASS-33'
  const { id, admin } = await store.handle({
    action: 'issue',
    merchant,
    reference,
    requestId: '7'.repeat(32),
    total: '10',
    title: 'Reunion',
    seller: 'Events',
    minutes: 15,
  })
  const before = await store.handle({ action: 'get', id, token: admin })
  await snapshot(file, dir)
  await assert.rejects(snapshot(file, dir), { code: 'EEXIST' })
  store.close()
  const restored = createStore(provider, join(dir, 'crew.sqlite'))
  try {
    const result = await restored.handle({
      action: 'recover',
      merchant,
      reference,
    })
    assert.equal(result.id, id)
    assert.equal(result.admin, admin)
    assert.equal(
      (await restored.handle({ action: 'get', id, token: admin })).leader,
      before.leader,
    )
  } finally {
    restored.close()
  }
})
