CREATE INDEX IF NOT EXISTS crew_payer_0 ON crew_order(json_extract(json_extract(payload,'$.crew[0].body'),'$.shares[0].address'), network);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_payer_1 ON crew_order(json_extract(json_extract(payload,'$.crew[0].body'),'$.shares[1].address'), network);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_payer_2 ON crew_order(json_extract(json_extract(payload,'$.crew[0].body'),'$.shares[2].address'), network);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_payer_3 ON crew_order(json_extract(json_extract(payload,'$.crew[0].body'),'$.shares[3].address'), network);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS crew_payer_4 ON crew_order(json_extract(json_extract(payload,'$.crew[0].body'),'$.shares[4].address'), network);
