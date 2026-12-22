// Anonymous, matched task measurements. No network calls or order credentials.
export function analyse(pairs) {
  if (!Array.isArray(pairs) || !pairs.length)
    throw Error('Provide at least one matched pair.')
  const values = [
    'setupSeconds',
    'followUps',
    'supportSeconds',
    'reconciliationSeconds',
    'deliverySeconds',
  ]
  const round = (n) => Math.round(n * 100) / 100
  const median = (xs) => {
    if (!xs.length) return null
    xs.sort((a, b) => a - b)
    return (
      (xs[Math.floor((xs.length - 1) / 2)] + xs[Math.floor(xs.length / 2)]) / 2
    )
  }
  const result = {}
  for (const method of ['current', 'crew']) {
    const times = [],
      failures = {},
      rows = pairs.map((pair) => pair[method])
    for (const [index, r] of rows.entries()) {
      if (
        !r ||
        !['confirmed', 'abandoned', 'failed', 'pending'].includes(r.outcome) ||
        values.some((k) => !Number.isSafeInteger(r[k]) || r[k] < 0) ||
        (r.outcome === 'confirmed'
          ? !Number.isSafeInteger(r.confirmSeconds) ||
            r.confirmSeconds < r.setupSeconds
          : r.confirmSeconds !== null)
      )
        throw Error('Check ' + method + ' observation in pair ' + (index + 1))
      if (r.outcome === 'confirmed') times.push(r.confirmSeconds)
      else {
        if (
          ![
            'wallet',
            'coordination',
            'liquidity',
            'deadline',
            'support',
            'network',
            'other',
          ].includes(r.cause)
        )
          throw Error('Choose a failure cause for pair ' + (index + 1))
        failures[r.cause] = (failures[r.cause] || 0) + 1
      }
    }
    result[method] = {
      attempts: rows.length,
      confirmed: times.length,
      abandoned: rows.filter((r) => r.outcome === 'abandoned').length,
      pending: rows.filter((r) => r.outcome === 'pending').length,
      failed: rows.filter((r) => r.outcome === 'failed').length,
      medianConfirmedSeconds: median(times),
      meanPerAttempt: Object.fromEntries(
        values.map((k) => [
          k,
          round(rows.reduce((a, r) => a + r[k], 0) / rows.length),
        ]),
      ),
      unconfirmedCauses: failures,
    }
  }
  const both = pairs.filter(
    (p) => p.current.outcome === 'confirmed' && p.crew.outcome === 'confirmed',
  )
  result.matchedConfirmed = both.length
  result.medianSecondsSaved = median(
    both.map((p) => p.current.confirmSeconds - p.crew.confirmSeconds),
  )
  return result
}
