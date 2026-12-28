import Checkout from '../checkout'
import Mainnet from '../mainnet/page'
import { canUseTestnet } from '../../service/deployment.mjs'
import { publicNetwork } from '../../service/network.mjs'

export const dynamic = 'force-dynamic'
export default function Sandbox() {
  return canUseTestnet() ? (
    <Checkout
      hosted
      sandbox
      network={publicNetwork({ ...process.env, CREW_ENVIRONMENT: 'sandbox' })}
    />
  ) : (
    <Mainnet />
  )
}
