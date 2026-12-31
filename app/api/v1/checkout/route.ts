import { canUsePayments, unavailable } from '../../../../service/deployment.mjs'
import { runWithNetwork } from '../../../../service/network.mjs'
import { handleCrew } from '../../crew/handler'
export const maxDuration = 120
export const runtime = 'nodejs'
export async function POST(req: Request) {
  if (!canUsePayments()) return unavailable()
  return runWithNetwork(req, () => handleCrew(req, true))
}
