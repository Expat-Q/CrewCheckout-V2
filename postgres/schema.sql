-- Sent as one simple query, so the transaction lock covers the entire install.
SELECT pg_advisory_xact_lock(720941451);

CREATE TABLE IF NOT EXISTS checkout (
  id integer PRIMARY KEY, version integer NOT NULL, payload text NOT NULL
);
CREATE TABLE IF NOT EXISTS crew_meta (
  id integer PRIMARY KEY CHECK (id=1), fingerprint text NOT NULL,
  swept bigint, errors integer
);
CREATE TABLE IF NOT EXISTS crew_auth (
  digest text PRIMARY KEY, expiry bigint NOT NULL, payload text NOT NULL
);
CREATE INDEX IF NOT EXISTS crew_expiry ON crew_auth(expiry);
CREATE TABLE IF NOT EXISTS crew_budget (
  minute bigint, action text, used integer NOT NULL, PRIMARY KEY(minute, action)
);
CREATE TABLE IF NOT EXISTS crew_order (
  id text PRIMARY KEY,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  network text NOT NULL DEFAULT 'testnet',
  version integer NOT NULL,
  merchant text NOT NULL,
  ref text NOT NULL,
  payload text NOT NULL,
  source text,
  due bigint,
  stale bigint,
  updated bigint NOT NULL,
  UNIQUE(network, source),
  UNIQUE(network, merchant, ref)
);
CREATE INDEX IF NOT EXISTS crew_due ON crew_order(network, due);
CREATE INDEX IF NOT EXISTS crew_stale ON crew_order(network, stale);
CREATE INDEX IF NOT EXISTS crew_history ON crew_order(network, merchant, rowid DESC);
CREATE TABLE IF NOT EXISTS crew_claim (claim text PRIMARY KEY, owner text NOT NULL);

-- A duplicate rolls back the order write, including its version increment.
-- Old claims survive retries, archival, and release of the fee source.
CREATE OR REPLACE FUNCTION crew_claim_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  journal json := NEW.payload::json;
  previous json;
  previous_count integer := 0;
  payment text := journal #>> '{crew,0,hash}';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    previous := OLD.payload::json;
    previous_count := coalesce(json_array_length(previous -> 'requests'), 0);
  ELSE
    INSERT INTO crew_claim(claim, owner)
      SELECT item ->> 'hash', NEW.id FROM json_array_elements(journal -> 'archive') AS item
      WHERE item ->> 'hash' IS NOT NULL;
  END IF;

  INSERT INTO crew_claim(claim, owner)
    SELECT NEW.network || '/' || NEW.merchant || '/' || (item ->> 'request'), NEW.id
    FROM json_array_elements(journal -> 'requests') WITH ORDINALITY AS requests(item, position_no)
    WHERE position_no > previous_count;

  IF payment IS NOT NULL AND (previous #>> '{crew,0,hash}') IS NULL THEN
    INSERT INTO crew_claim(claim, owner) VALUES(payment, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='crew_order'::regclass AND tgname='crew_claim_write') THEN
    CREATE TRIGGER crew_claim_write AFTER INSERT OR UPDATE ON crew_order
      FOR EACH ROW EXECUTE FUNCTION crew_claim_order();
  END IF;
END;
$$;

-- The version marker becomes visible only when this installation commits.
-- Bump the name in database.mjs as well when adding a migration.
CREATE TABLE IF NOT EXISTS crew_schema_v1 (installed_at timestamptz PRIMARY KEY);
INSERT INTO crew_schema_v1
  SELECT now() WHERE NOT EXISTS (SELECT FROM crew_schema_v1);
CREATE TABLE IF NOT EXISTS crew_schema_v2 (installed_at timestamptz PRIMARY KEY);
INSERT INTO crew_schema_v2
  SELECT now() WHERE NOT EXISTS (SELECT FROM crew_schema_v2);
CREATE TABLE IF NOT EXISTS crew_schema_v3 (installed_at timestamptz PRIMARY KEY);
INSERT INTO crew_schema_v3
  SELECT now() WHERE NOT EXISTS (SELECT FROM crew_schema_v3);
