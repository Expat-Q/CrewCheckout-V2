// Single supervisor. Its only ledger task is reconciliation, never submission.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { createStore } from '../service/store.mjs'
import * as stellar from '../service/stellar.mjs'

process.umask(0o077)
const port = process.env.PORT || '3000'
const host = process.env.CREW_BIND || '127.0.0.1'
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
  throw Error('Invalid PORT')
const file = 'local/crew.sqlite'
const key = file + '.order-key'
const marker = 'local/worker-' + process.pid
const requireData = process.env.CREW_REQUIRE_EXISTING || '0'
if (!['0', '1'].includes(requireData))
  throw Error('Invalid CREW_REQUIRE_EXISTING')
if (requireData === '1' && (!existsSync(file) || !existsSync(key))) {
  throw Error(
    'Expected an existing pilot database and order key. Check the mounted volume.',
  )
}
if (existsSync(file) && !statSync(file).size)
  throw Error('Empty database. Restore a valid snapshot first.')
if (!existsSync(file) && existsSync(key))
  throw Error(
    'Missing database. Restore the matching snapshot before starting.',
  )
// Use a separate database for the process lock so checkout writes are never blocked.
// SQLite releases it on exit, including after a crash. Only one supervisor per volume.
mkdirSync('local', { recursive: true, mode: 0o700 })
const lock = new DatabaseSync('local/supervisor.sqlite')
try {
  lock.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE')
} catch {
  lock.close()
  throw Error(
    'Cannot lock the pilot volume. Stop any previous instance and check storage permissions.',
  )
}
const store = createStore(stellar)
let web,
  exited,
  stopping = false
const interrupt = new AbortController()
function stop() {
  if (stopping) return
  stopping = true
  interrupt.abort()
  rmSync(marker, { force: true })
  web?.kill('SIGTERM')
  // Leave unresolved payments in SQLite for recovery at the next start.
  setTimeout(() => {
    web?.kill('SIGKILL')
    process.exit(1)
  }, 30000).unref()
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop)
try {
  rmSync(marker, { force: true })
  const db = new DatabaseSync(file, { readOnly: true })
  let sample
  try {
    if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
      throw Error('Database integrity check failed')
    sample = db
      .prepare('SELECT merchant, ref AS reference FROM crew_orders LIMIT 1')
      .get()
  } finally {
    db.close()
  }
  if (sample) await store.handle({ action: 'recover', ...sample })
  else if (!existsSync(key))
    writeFileSync(key, randomBytes(32), { mode: 0o600, flag: 'wx' })
  if (readFileSync(key).length !== 32) throw Error('Invalid order key')
  const tick = async () => {
    const result = await store.sweep()
    if (result.errors || result.escalated)
      console.warn('Reconciliation needs attention', result)
    if (!stopping) writeFileSync(marker, 'ok', { mode: 0o600 })
  }
  await tick()
  if (!stopping) {
    web = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'start', '-H', host, '-p', port],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          CREW_PILOT_PID: String(process.pid),
          NEXT_TELEMETRY_DISABLED: '1',
        },
      },
    )
    exited = once(web, 'exit').then(
      () => {
        if (!stopping) {
          process.exitCode = 1
          stop()
        }
      },
      () => {
        process.exitCode = 1
        stop()
      },
    )
    while (!stopping) {
      await sleep(5000, null, { signal: interrupt.signal }).catch((e) => {
        if (e.name !== 'AbortError') throw e
      })
      if (!stopping) await tick()
    }
  }
} catch {
  console.error(
    'Pilot startup or storage check failed. Check volume permissions, database integrity and matching key.',
  )
  process.exitCode = 1
} finally {
  stop()
  await exited
  store.close()
  lock.close()
}
