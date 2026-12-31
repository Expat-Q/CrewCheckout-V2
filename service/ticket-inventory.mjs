// The immutable reference ends in "-tier-slot-generation". The prefix remains
// available even after retention erases the order body. One indexed seek per
// catalog slot (at most 500), independent of the number of prior generations.
export function slotKeys(event, prefix) {
  return JSON.stringify(
    event.tiers.flatMap(({ capacity }, tier) =>
      Array.from(
        { length: capacity },
        (_, slot) => prefix + tier + '-' + slot + '-',
      ),
    ),
  )
}

const slot = "rtrim(ref,'0123456789')"
const generation = `CAST(substr(ref,length(${slot})+1) AS INTEGER)`
export const sqliteSlotIndex = `CREATE INDEX IF NOT EXISTS crew_local_ticket_slot
  ON crew_orders(merchant,${slot},${generation} DESC) WHERE ref GLOB 'tk-*';`

export const sqliteInventory = `SELECT m.ref,c.body FROM json_each(?) AS seat
  CROSS JOIN crew_orders m CROSS JOIN crew c
  WHERE m.id=(SELECT id FROM crew_orders INDEXED BY crew_local_ticket_slot
    WHERE merchant=? AND ref GLOB 'tk-*' AND ${slot}=seat.value
    ORDER BY ${generation} DESC LIMIT 1) AND c.id=m.id`

export const d1Inventory = `SELECT o.id,o.version,o.payload FROM json_each(?) AS seat
  CROSS JOIN crew_order o
  WHERE o.id=(SELECT id FROM crew_order INDEXED BY crew_ticket_slot
    WHERE network=? AND merchant=? AND ref GLOB 'tk-*' AND ${slot}=seat.value
    ORDER BY ${generation} DESC LIMIT 1)`

export const pgInventory = `SELECT o.id,o.version,o.payload FROM json_array_elements_text(?::json) AS seat
  CROSS JOIN LATERAL (SELECT id,version,payload FROM crew_order
    WHERE network=? AND merchant=? AND ref ~ '^tk-[0-9a-f]{24}-[0-4]-[0-9]{1,2}-[0-9]+$'
    AND ${slot}=seat.value
    ORDER BY CAST(substr(ref,length(${slot})+1) AS numeric) DESC LIMIT 1) o`
