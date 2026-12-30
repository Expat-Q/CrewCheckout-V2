// Standalone timer for the Vercel/Neon deployment. No D1 or wallet access.
// Never forward the cron credential to redirects or a user-supplied URL.
export default {
  async scheduled(_event, env) {
    if (!env.CRON_SECRET) throw Error('Missing recovery credential')
    const response = await fetch('https://crew-checkout.vercel.app/api/cron', {
      headers: { Authorization: 'Bearer ' + env.CRON_SECRET },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(55000),
    })
    if (!response.ok)
      throw Error('Recovery needs review (HTTP ' + response.status + ')')
    const report = await response.json()
    if (report.ok !== true || !Number.isSafeInteger(report.examined))
      throw Error('Missing recovery acknowledgement')
  },
}
