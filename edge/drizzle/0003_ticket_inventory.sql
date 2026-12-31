-- Immutable references also cover legacy and purged sales. Each new hold
-- participates in the unique index until settlement or definitive release.
-- Older holds remain visible to inventory without invalidating an upgrade
-- where two legacy checkouts already exist for one buyer.
CREATE INDEX IF NOT EXISTS crew_ticket_slot ON crew_order(
 network,merchant,rtrim(ref,'0123456789'),
 CAST(substr(ref,length(rtrim(ref,'0123456789'))+1) AS INTEGER) DESC
) WHERE ref GLOB 'tk-*';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS crew_ticket_buyer ON crew_order(
 network,
 json_extract(json_extract(payload,'$.crew[0].body'),'$.eventId'),
 json_extract(json_extract(payload,'$.crew[0].body'),'$.ticketBuyer')
) WHERE json_extract(json_extract(payload,'$.crew[0].body'),'$.ticketGeneration') IS NOT NULL
 AND json_extract(json_extract(payload,'$.crew[0].body'),'$.status') NOT IN ('settled','failed','unpaid')
 AND (json_extract(json_extract(payload,'$.crew[0].body'),'$.status') NOT IN ('expired','cancelled')
      OR json_extract(payload,'$.crew[0].hash') IS NOT NULL);
