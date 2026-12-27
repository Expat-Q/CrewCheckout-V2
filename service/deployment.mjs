// Deployment role comes from the server alone. No live payment adapter exists.
export function canUseTestnet(
  env = typeof process === 'undefined' ? {} : process.env,
) {
  if (env.CREW_ENVIRONMENT !== undefined)
    return env.CREW_ENVIRONMENT === 'sandbox'
  // Local, disposable SQLite development only.
  return !env.VERCEL && !env.DATABASE_URL
}

export function unavailable() {
  return Response.json(
    { error: 'Payments are disabled on this deployment.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}

export function sandboxUrl(env = process.env) {
  try {
    const url = new URL(env.CREW_SANDBOX_ORIGIN)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    )
      return url.origin + '/sandbox'
  } catch {}
  return null
}
