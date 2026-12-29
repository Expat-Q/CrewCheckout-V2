-- Apply after 0000, with all writers stopped. Existing snapshots remain locked
-- until the original key has been bound and the legacy row migrated offline.
CREATE TABLE IF NOT EXISTS crew_meta (id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL, swept INTEGER, errors INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crew_auth (digest TEXT PRIMARY KEY, expiry INTEGER NOT NULL, payload TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_expiry ON crew_auth(expiry);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crew_budget (minute INTEGER, action TEXT, used INTEGER NOT NULL, PRIMARY KEY(minute, action));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crew_order (
 id TEXT PRIMARY KEY,
 network TEXT NOT NULL DEFAULT 'testnet',
 version INTEGER NOT NULL,
 merchant TEXT NOT NULL,
 ref TEXT NOT NULL,
 payload TEXT NOT NULL,
 source TEXT,
 due INTEGER,
 stale INTEGER,
 updated INTEGER NOT NULL,
 UNIQUE(network,source),
 UNIQUE(network,merchant,ref)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_due ON crew_order(network,due);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_stale ON crew_order(network,stale);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_history ON crew_order(network,merchant);
--> statement-breakpoint
-- These secondary keys are never transferable, including on retry.
CREATE TABLE IF NOT EXISTS crew_claim (claim TEXT PRIMARY KEY, owner TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS crew_claim_insert AFTER INSERT ON crew_order
BEGIN
 INSERT INTO crew_claim SELECT NEW.network || '/' || NEW.merchant || '/' || json_extract(value,'$.request'), NEW.id FROM json_each(NEW.payload,'$.requests');
 INSERT INTO crew_claim SELECT json_extract(value,'$.hash'), NEW.id FROM json_each(NEW.payload,'$.archive') WHERE json_extract(value,'$.hash') IS NOT NULL;
 INSERT INTO crew_claim SELECT json_extract(NEW.payload,'$.crew[0].hash'), NEW.id WHERE json_extract(NEW.payload,'$.crew[0].hash') IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS crew_claim_update AFTER UPDATE ON crew_order
BEGIN
 INSERT INTO crew_claim SELECT NEW.network || '/' || NEW.merchant || '/' || json_extract(value,'$.request'), NEW.id FROM json_each(NEW.payload,'$.requests') WHERE CAST(key AS INTEGER) >= json_array_length(OLD.payload,'$.requests');
 INSERT INTO crew_claim SELECT json_extract(NEW.payload,'$.crew[0].hash'), NEW.id WHERE json_extract(NEW.payload,'$.crew[0].hash') IS NOT NULL AND json_extract(OLD.payload,'$.crew[0].hash') IS NULL;
END;
