import { DatabaseSync, backup } from 'node:sqlite'
import { join } from 'node:path'
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'

// The output path must be new. Only restore offline into a clean location.
export async function snapshot(file, destination) {
  const key = readFileSync(file + '.order-key')
  if (key.length !== 32) throw Error('Invalid order key.')
  const source = new DatabaseSync(file, { readOnly: true })
  try {
    mkdirSync(destination, { mode: 0o700 })
    try {
      const out = join(destination, 'crew.sqlite')
      await backup(source, out)
      chmodSync(out, 0o600)
      const check = new DatabaseSync(out, { readOnly: true })
      try {
        if (
          check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok'
        )
          throw Error('Snapshot integrity check failed.')
        check.prepare('SELECT COUNT(*) FROM crew_orders').get()
      } finally {
        check.close()
      }
      writeFileSync(out + '.order-key', key, { flag: 'wx', mode: 0o600 })
    } catch (e) {
      rmSync(destination, { recursive: true, force: true })
      throw e
    }
  } finally {
    source.close()
  }
}
