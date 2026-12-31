import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { createStore } from '../service/store.mjs'
import { ticketSchedule } from '../service/ticket-time.mjs'
import { key } from './fixtures/gateway.mjs'
const schedule = {
  eventDate: '2030-02-04',
  eventTime: '19:00',
  timeZone: 'Africa/Lagos',
}
const epoch = (value) => Date.parse(value) / 1000

test('Ticket dates are local to the venue, with a full hold before the start', () => {
  const { startsAt, salesCloseAt } = ticketSchedule(schedule)
  assert.equal(startsAt, epoch('2030-02-04T18:00:00Z'))
  assert.equal(startsAt - salesCloseAt, 900)
  assert.equal(
    ticketSchedule({ ...schedule, salesClose: '2030-02-03T23:59' })
      .salesCloseAt,
    epoch('2030-02-03T22:59:00Z'),
  )
  assert.equal(
    ticketSchedule({ ...schedule, timeZone: 'Asia/Kathmandu' }).startsAt,
    epoch('2030-02-04T13:15:00Z'),
  )
  for (const bad of [
    { eventTime: undefined },
    { timeZone: 'unknown' },
    { salesClose: '2030-02-04T18:46' },
    { salesClose: '2030-02-04T19:00' },
    { eventTime: '24:00' },
    { eventDate: '2030-02-30' },
  ])
    assert.throws(
      () => ticketSchedule({ ...schedule, ...bad }),
      (err) => err.httpStatus === 400,
    )
})
test('Nonexistent and repeated DST wall times require another time', () => {
  for (const [eventDate, eventTime] of [
    ['2026-03-08', '02:30'],
    ['2026-11-01', '01:30'],
  ]) {
    assert.throws(
      () =>
        ticketSchedule({ eventDate, eventTime, timeZone: 'America/New_York' }),
      /skipped or repeated/,
    )
  }
})
test('Closed sales block new holds, preserve paid or active recovery, and expired attempts require a fresh hold', async (t) => {
  const { salesCloseAt } = ticketSchedule(schedule)
  let now = salesCloseAt - 1800
  const store = createStore(
    { merchantCheck: async () => {} },
    ':memory:',
    () => now,
  )
  t.after(() => store.close())
  const publish = {
    ...schedule,
    action: 'publishEvent',
    requestId: key(),
    merchant: Keypair.random().publicKey(),
    seller: 'Club',
    venue: 'Hall',
    support: 'help@example.com',
    title: 'Party',
    tiers: [{ name: 'Floor', capacity: 2, price: '10' }],
  }
  const { id } = await store.tickets(publish)
  const info = () => store.tickets({ action: 'event', id })
  const hold = {
    action: 'reserveTicket',
    id,
    buyer: Keypair.random().publicKey(),
    tier: 0,
    requestId: key(),
  }
  const first = await store.tickets(hold)
  assert.deepEqual(await store.tickets(hold), first)
  now += 901
  await assert.rejects(
    store.tickets(hold),
    (e) => e.httpStatus === 410 && /new hold/.test(e.message),
  )
  now = salesCloseAt - 1
  const fresh = { ...hold, requestId: key() }
  const last = await store.tickets(fresh)
  assert.notEqual(last.id, first.id)
  assert.equal((await info()).closed, false)
  now++
  assert.equal((await info()).closed, true)
  assert.deepEqual(await store.tickets(fresh), last)
  await assert.rejects(
    store.tickets({
      ...hold,
      requestId: key(),
      buyer: Keypair.random().publicKey(),
    }),
    /sales are closed/,
  )
  now += 901
  await assert.rejects(
    store.tickets({ ...publish, requestId: key() }),
    /future sales/,
  )
  await assert.rejects(
    store.tickets({ ...hold, requestId: key() }),
    /sales are closed/,
  )
})
