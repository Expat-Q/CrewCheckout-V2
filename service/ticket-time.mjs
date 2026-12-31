// A datetime-local value has no offset. Check both sides of a possible
// daylight-saving transition and require exactly one matching instant.
function requireTime(valid, message) {
  if (!valid)
    throw Object.assign(new Error(message), {
      publicMessage: message,
      httpStatus: 400,
    })
}

function instant(local, zone) {
  requireTime(
    typeof local === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local),
    'Enter the date and time to the nearest minute.',
  )
  const nominal = Date.parse(local + ':00Z')
  requireTime(
    Number.isFinite(nominal) &&
      new Date(nominal).toISOString().slice(0, 16) === local,
    'Choose a valid date and time.',
  )
  const wallTime = (ms) => {
    const parts = Object.fromEntries(
      zone.formatToParts(ms).map(({ type, value }) => [type, value]),
    )
    return Date.UTC(
      +parts.year,
      +parts.month - 1,
      +parts.day,
      +parts.hour,
      +parts.minute,
    )
  }
  const offsets = new Set(
    [-86400000, 0, 86400000].map(
      (delta) => wallTime(nominal + delta) - (nominal + delta),
    ),
  )
  const found = [...offsets]
    .map((offset) => nominal - offset)
    .filter((ms) => wallTime(ms) === nominal)
  requireTime(
    found.length === 1,
    'This time is skipped or repeated in the venue time zone. Choose a different time.',
  )
  return found[0] / 1000
}
export const holdSeconds = 15 * 60
export function ticketSchedule({ eventDate, eventTime, timeZone, salesClose }) {
  requireTime(
    typeof eventTime === 'string' && /^\d\d:\d\d$/.test(eventTime),
    'Enter the event start time.',
  )
  let zone
  if (
    typeof timeZone === 'string' &&
    timeZone.length <= 64 &&
    /^(UTC|[A-Za-z_]+\/[A-Za-z0-9_+\-/]+)$/.test(timeZone)
  ) {
    try {
      zone = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
    } catch {}
  }
  requireTime(zone, 'Choose a valid venue time zone.')
  const startsAt = instant(eventDate + 'T' + eventTime, zone)
  const latest = startsAt - holdSeconds
  const salesCloseAt =
    salesClose === undefined || salesClose === ''
      ? latest
      : instant(salesClose, zone)
  requireTime(
    salesCloseAt <= latest,
    'Close sales at least 15 minutes before the event to allow buyers to finish paying.',
  )
  return { eventTime, timeZone, startsAt, salesCloseAt }
}
