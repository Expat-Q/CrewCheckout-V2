// Start from the same directory and with the same persistent storage as Next.
// This process checks settlement only. It never submits or retries a transfer.
import { setTimeout as sleep } from 'node:timers/promises'
import { createStore } from '../service/store.mjs'
import * as stellar from '../service/stellar.mjs'

const store = createStore(stellar)
const once = process.argv.includes('--once')
let running = true
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    running = false
  })
try {
  do {
    try {
      const { examined, errors, escalated } = await store.sweep()
      if (once || errors || escalated)
        console.log('Order reconciliation', { examined, errors, escalated })
      if (once && errors) process.exitCode = 1
    } catch {
      console.error('Order reconciliation unavailable. Verify database access.')
      if (once) process.exitCode = 1
    }
    if (!once && running) await sleep(5000)
  } while (!once && running)
} finally {
  store.close()
}
