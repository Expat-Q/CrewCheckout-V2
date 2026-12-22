// Offline orchestration experiment. Private server methods, no HTTP input.
// Caller supplies a verified testnet snapshot, a verified-signature gate and a
// trusted ledger reader. This module neither parses XDR nor holds wallet keys.
import { DatabaseSync } from 'node:sqlite';

const positive = n => Number.isSafeInteger(n) && n > 0;
const text = s => typeof s === 'string' && s.trim().length > 0;
const units = s => typeof s === 'string' && /^[1-9]\d{0,18}$/.test(s)
  && BigInt(s) <= 9223372036854775807n;

export class Coordinator {
  #db;
  #now;

  constructor(file, clock = () => Math.floor(Date.now() / 1000)) {
    this.#now = clock;
    this.#db = new DatabaseSync(file);
    this.#db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS versions(
        invoice TEXT NOT NULL, version INTEGER NOT NULL,
        hash TEXT UNIQUE NOT NULL, source TEXT NOT NULL, seq TEXT NOT NULL,
        maxTime INTEGER NOT NULL, firstLedger INTEGER NOT NULL,
        merchant TEXT NOT NULL, asset TEXT NOT NULL, amount TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('READY_TO_SIGN','READY_TO_SUBMIT',
          'SUBMITTING','CONFIRMATION_PENDING','SETTLED','EXPIRED','FAILED')),
        evidence TEXT, PRIMARY KEY(invoice, version)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS invoice_lock ON versions(invoice)
        WHERE state NOT IN ('FAILED','EXPIRED');
      CREATE UNIQUE INDEX IF NOT EXISTS source_lock ON versions(source)
        WHERE state NOT IN ('FAILED','EXPIRED','SETTLED');
      CREATE TABLE IF NOT EXISTS fulfillment_outbox(
        invoice TEXT PRIMARY KEY, hash TEXT UNIQUE NOT NULL REFERENCES versions(hash)
      );
    `);
  }

  close() { this.#db.close(); }

  #atomic(fn) {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.#db.exec('COMMIT');
      return result;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  read(hash) {
    const row = this.#db.prepare('SELECT * FROM versions WHERE hash=?').get(hash);
    if (!row) throw Error('Unknown transaction');
    return row;
  }

  events() {
    return this.#db.prepare('SELECT * FROM fulfillment_outbox ORDER BY invoice').all();
  }

  // firstLedger must precede any possible distribution of the frozen body.
  // The expected version guards stale requests, even after a later failure.
  freeze({ invoice, hash, source, seq, maxTime, firstLedger, merchant, asset, amount }, expectedVersion = 0) {
    if (![invoice, hash, source, merchant, asset].every(text) || !/^[a-f0-9]{64}$/.test(hash)
        || !positive(maxTime) || maxTime <= this.#now() || !positive(firstLedger)
        || !units(seq) || !units(amount)) throw Error('Invalid frozen snapshot');
    return this.#atomic(() => {
      const prev = this.#db.prepare('SELECT * FROM versions WHERE invoice=? ORDER BY version DESC LIMIT 1').get(invoice);
      if ((prev?.version ?? 0) !== expectedVersion) throw Error('Stale version');
      if (prev && (!['FAILED','EXPIRED'].includes(prev.state)
          || merchant !== prev.merchant || asset !== prev.asset || amount !== prev.amount))
        throw Error('Replacement forbidden');
      this.#db.prepare(`INSERT INTO versions(invoice, version, hash, source, seq, maxTime,
        firstLedger, merchant, asset, amount, state) VALUES(?,?,?,?,?,?,?,?,?,?,'READY_TO_SIGN')`)
        .run(invoice, expectedVersion + 1, hash, source, seq, maxTime, firstLedger, merchant, asset, amount);
      return this.read(hash);
    });
  }

  // Only called after external aggregate verification, never on a client claim.
  verifiedSignaturesReady(hash) {
    return this.#db.prepare(`UPDATE versions SET state='READY_TO_SUBMIT'
      WHERE hash=? AND state='READY_TO_SIGN' AND maxTime>?`).run(hash, this.#now()).changes === 1;
  }

  // Stop signing or submitting. This cannot revoke signatures.
  hold(hash) {
    return this.#db.prepare(`UPDATE versions SET state='CONFIRMATION_PENDING'
      WHERE hash=? AND state IN ('READY_TO_SIGN','READY_TO_SUBMIT')`).run(hash).changes === 1;
  }

  async submit(hash, sendVerifiedEnvelope) {
    // A single atomic autocommit publishes the durable claim before I/O.
    const claim = this.#db.prepare(`UPDATE versions SET state='SUBMITTING'
      WHERE hash=? AND state='READY_TO_SUBMIT' AND maxTime>? RETURNING hash`).get(hash, this.#now());
    if (!claim) return false;
    try {
      await sendVerifiedEnvelope(hash);
    } finally {
      // Even a 200 needs independent reconciliation. A crash before this
      // statement leaves SUBMITTING, also recoverable by polling.
      this.#db.prepare(`UPDATE versions SET state='CONFIRMATION_PENDING'
        WHERE hash=? AND state='SUBMITTING'`).run(hash);
    }
    return true;
  }

  async poll(hash, lookupVerified) {
    const row = this.read(hash);
    if (!['SUBMITTING','CONFIRMATION_PENDING'].includes(row.state)) return row.state;
    const proof = await lookupVerified(Object.freeze(row));
    if (proof == null) return this.read(hash).state; // includes 404 or incomplete indexing
    if (proof.network !== 'TESTNET' || proof.hash !== hash) throw Error('Wrong ledger identity');
    let next;
    if (proof.kind === 'absent') {
      if (proof.complete !== true || !positive(proof.fromLedger) || proof.fromLedger > row.firstLedger
          || !positive(proof.throughLedger) || proof.throughLedger < row.firstLedger
          || !positive(proof.closeTime) || proof.closeTime <= row.maxTime)
        throw Error('Cannot prove expiry');
      next = 'EXPIRED';
    } else {
      if (!positive(proof.ledger) || proof.ledger < row.firstLedger || proof.source !== row.source
          || proof.seq !== row.seq || proof.consumed !== true) throw Error('No matching inclusion');
      if (proof.kind === 'failed') next = 'FAILED';
      else if (proof.kind === 'success' && proof.operationsVerified === true
               && proof.merchant === row.merchant && proof.asset === row.asset
               && proof.amount === row.amount) next = 'SETTLED';
      else throw Error('Unverified settlement');
    }
    return this.#atomic(() => {
      const changed = this.#db.prepare(`UPDATE versions SET state=?, evidence=?
        WHERE hash=? AND state IN ('SUBMITTING','CONFIRMATION_PENDING')`)
        .run(next, JSON.stringify(proof), hash).changes;
      if (changed && next === 'SETTLED') this.#db.prepare(
        'INSERT INTO fulfillment_outbox(invoice, hash) VALUES(?,?)').run(row.invoice, hash);
      return this.read(hash).state;
    });
  }
}
