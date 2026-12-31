// API keys are accepted only on the server endpoint. The browser endpoint
// continues to require same-origin requests and wallet proofs.
export function serverIntent(req, body) {
  const key = req.headers.get('x-crew-key')
  const match = key?.match(/^cc_test_(G[A-Z2-7]{55})\.[\w-]{32}$/)
  if (!match || req.headers.has('origin') || req.headers.has('sec-fetch-site'))
    return
  if (!body || !['create', 'status'].includes(body.action)) return
  const fields =
    body.action === 'create'
      ? ['seller', 'title', 'total', 'minutes', 'delivery', 'policy', 'support']
      : []
  if (
    Object.keys(body).some(
      (k) => !['action', 'reference', ...fields].includes(k),
    )
  )
    return
  return {
    ...body,
    action: body.action === 'create' ? 'sdkCreate' : 'sdkStatus',
    merchant: match[1],
    apiKey: key,
  }
}
