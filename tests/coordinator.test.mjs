// Offline fixtures. No wallet, money, or network involved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { Coordinator } from '../prototype/coordinator.mjs';

const hash = 'a'.repeat(64);
const frozen = { invoice:'event-1', hash, source:'A', seq:'12', firstLedger:70,
  maxTime:300, merchant:'venue', asset:'CREWUSD:issuer', amount:'100000000' };
const fresh = { ...frozen, hash:'b'.repeat(64), firstLedger:81, maxTime:600 };
const success = { network:'TESTNET', hash, kind:'success', ledger:78, source:'A', seq:'12',
  consumed:true, merchant:'venue', asset:'CREWUSD:issuer', amount:'100000000', operationsVerified:true };

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(),'crewcheckout-'));
  const file = join(dir, 'test.sqlite');
  let now = 100;
  const opened = new Set();
  function open() {
    const c = new Coordinator(file, () => now);
    opened.add(c);
    return c;
  }
  t.after(() => {
    for (const c of opened) c.close();
    rmSync(dir, {recursive:true,force:true});
  });
  const a = open();
  a.freeze(frozen);
  return { a, open, advance: s => { now = s; }, close: c => { c.close(); opened.delete(c); } };
}

test('offline E | 504 after durable claim, restart, 404, lagged success and concurrent reconciliation', async t => {
  const { a, open, close, advance } = setup(t);
  assert.equal(a.verifiedSignaturesReady(hash), true);
  const b = open();
  await assert.rejects(a.submit(hash, async sent => {
    assert.equal(sent, hash);
    assert.equal(b.read(sent).state, 'SUBMITTING');
    assert.equal(await b.submit(sent, assert.fail), false);
    throw Error('504');
  }), /504/);
  close(a); close(b);
  advance(301);
  const c = open(), d = open();
  assert.equal(await c.poll(hash, () => null), 'CONFIRMATION_PENDING');
  assert.throws(() => c.freeze(fresh,1), /forbidden/);
  assert.equal(c.events().length, 0);
  await Promise.all([c,d].map(db => db.poll(hash, () => success)));
  assert.equal(c.read(hash).state, 'SETTLED');
  assert.equal(d.events().length, 1);
  assert.equal(d.events()[0].hash, hash);
  assert.throws(() => d.freeze(fresh,1), /forbidden/);
});

test('offline | a second connection can reconcile during a stalled request', async t => {
  const { a, open } = setup(t);
  a.verifiedSignaturesReady(hash);
  const b = open();
  await a.submit(hash, () => b.poll(hash, () => success));
  assert.equal(a.read(hash).state,'SETTLED');
  assert.equal(a.events().length,1);
});

test('offline | hold and local timeout cannot release an executable version', async t => {
  const { a, advance } = setup(t);
  assert.equal(await a.submit(hash, assert.fail),false);
  advance(301);
  assert.equal(a.verifiedSignaturesReady(hash),false);
  a.hold(hash);
  const absence = { network:'TESTNET', hash, kind:'absent', fromLedger:70,
    throughLedger:80, closeTime:301, complete:true };
  for (const patch of [{closeTime:300},{complete:false},{fromLedger:71},{throughLedger:69}])
    await assert.rejects(a.poll(hash, () => ({...absence,...patch})), /prove expiry/);
  assert.throws(() => a.freeze(fresh,1), /forbidden/);
  assert.equal(await a.poll(hash, () => absence), 'EXPIRED');
  assert.equal(a.freeze(fresh,1).version,2);
  assert.equal(a.verifiedSignaturesReady(hash),false);
  assert.equal(await a.submit(fresh.hash, assert.fail),false);
});

test('offline | no fulfillment from HTTP success or a mismatched receipt', async t => {
  const { a } = setup(t);
  a.verifiedSignaturesReady(hash);
  await a.submit(hash, () => ({status:200,successful:true}));
  for (const patch of [{merchant:'other'},{asset:'CREWUSD:other'},{amount:'1'},
    {operationsVerified:false},{hash:fresh.hash},{network:'PUBLIC'},{seq:'13'},
    {kind:'failed',consumed:false}])
    await assert.rejects(a.poll(hash, () => ({...success,...patch})));
  assert.equal(a.read(hash).state, 'CONFIRMATION_PENDING');
  assert.equal(a.events().length, 0);
  assert.equal(await a.poll(hash, () => ({...success, kind:'failed'})), 'FAILED');
  assert.throws(() => a.freeze({...fresh,merchant:'other'},1), /forbidden/);
  assert.equal(a.freeze({...fresh,seq:'13'},1).version,2);
  assert.equal(a.events().length,0);
});

test('offline | stale writers, invalid amounts and competing source reservations fail', t => {
  const { open } = setup(t);
  const b = open();
  assert.throws(() => b.freeze(fresh), /Stale/);
  assert.throws(() => b.freeze({...fresh,invoice:'second'}), /UNIQUE/);
  for (const amount of [1.1,'0','1.2','9223372036854775808'])
    assert.throws(() => b.freeze({...fresh,amount}), /Invalid/);
});
