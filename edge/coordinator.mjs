import { createStore } from '../service/store.mjs'
import { accountLimits, createGateway } from '../service/gateway.mjs'
import { getNetwork } from '../service/network.mjs'
import { checkRefund } from '../service/refunds.mjs'
import * as stellar from '../service/stellar.mjs'
import {
  sql,
  budget,
  now,
  checkKey,
  readOrders,
  merchantSummary,
  snapshot,
  credentials,
} from './storage.mjs'

export async function transact(env, data, origin, cookie) {
  const db = env.DB
  await checkKey(env)
  const auth = await credentials(db, cookie, data.proof)
  // An optimistic retry is still the same authenticated request.
  let charged
  async function permit(action, account) {
    if (charged === account) return true
    if (!(await budget(db, action, accountLimits[action], account)))
      return false
    charged = account
    return true
  }
  for (let pass = 0; ; pass++) {
    const state = snapshot(await readOrders(db, data))
    const sessions = new Map(auth.sessions),
      pending = new Map(auth.pending)
    let submitted = false,
      failure
    const provider = {
      ...stellar,
      summary: (merchant, ts) => merchantSummary(db, merchant, ts),
      async submit(envelope) {
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        submitted = true
        return stellar.submit(envelope)
      },
      async reconcile(o) {
        // Save the poll lease before asking Horizon for a result.
        if (failure) throw failure
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        return stellar.reconcile(o)
      },
      async reconcileRefund(o, clock) {
        if (failure) throw failure
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        return checkRefund(o, clock)
      },
    }
    const store = createStore(provider, {
      key: env.CREW_ORDER_KEY,
      data: state.data,
    })
    const run = createGateway(store, Date.now, sessions, pending, permit)
    let result, error
    try {
      result = await run(data, origin, cookie)
    } catch (e) {
      error = e
    }
    try {
      if (failure) throw failure
      await state.flush(db)
    } catch (e) {
      if (
        e.conflict &&
        !submitted &&
        pass < 2 &&
        [
          'issue',
          'sdkCreate',
          'sdkStatus',
          'publishEvent',
          'reserveTicket',
          'personal',
          'join',
          'get',
          'history',
          'personalHistory',
          'sign',
        ].includes(data.action)
      )
        continue
      throw e
    }
    if (error) throw error
    await auth.save(sessions, pending)
    return result
  }
}

export async function sweep(env, deadline = Infinity) {
  const db = env.DB
  await checkKey(env)
  await sql(db, 'DELETE FROM crew_auth WHERE expiry<=?', Date.now()).run()
  await sql(
    db,
    'DELETE FROM crew_budget WHERE minute<?',
    Math.floor(now() / 60),
  ).run()
  const net = getNetwork().id
  const rows = (
    await sql(
      db,
      'SELECT version,payload FROM crew_order WHERE network=? AND due<=? ORDER BY due, rowid LIMIT 25',
      net,
      now(),
    ).all()
  ).results
  let errors = 0,
    examined = 0
  for (const row of rows) {
    // Leave unstarted orders due for the next invocation.
    if (Date.now() >= deadline) break
    examined++
    const state = snapshot([row])
    let failure
    const provider = {
      ...stellar,
      async reconcile(o) {
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        return stellar.reconcile(o)
      },
      async reconcileRefund(o, clock) {
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        return checkRefund(o, clock)
      },
    }
    try {
      const store = createStore(provider, {
        key: env.CREW_ORDER_KEY,
        data: state.data,
      })
      const report = await store.sweep()
      if (failure) throw failure
      errors += report.errors
      await state.flush(db)
    } catch (e) {
      if (!e.conflict) errors++
    }
  }
  await sql(
    db,
    'UPDATE crew_meta SET swept=?,errors=? WHERE id=1',
    now(),
    errors,
  ).run()
  const { stale } = await sql(
    db,
    'SELECT count(*) stale FROM crew_order WHERE stale<=?',
    now(),
  ).first()
  if (stale || errors)
    console.error('Settlement requires review', { errors, stale })
  return { examined, errors, stale }
}
