import Checkout from '../checkout'
import Mainnet from '../mainnet/page'
import { canUseTestnet } from '../../service/deployment.mjs'

export const dynamic = 'force-dynamic'
export default function Sandbox() {
  return canUseTestnet() ? <Checkout hosted sandbox /> : <Mainnet />
}
