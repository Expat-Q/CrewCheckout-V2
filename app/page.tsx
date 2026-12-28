import Checkout from './checkout'
import Mainnet from './mainnet/page'
import { canUsePayments } from '../service/deployment.mjs'
import { publicNetwork } from '../service/network.mjs'

export const dynamic = 'force-dynamic'
export default function Page() {
  return canUsePayments() ? (
    <Checkout hosted network={publicNetwork()} />
  ) : (
    <Mainnet />
  )
}
