export class CheckoutError extends Error {
  status: number
  retryAfter?: number
}
export interface Order {
  reference: string
  title: string
  seller: string
  total: string
  minutes?: number
  delivery?: string
  support?: string
  policy?: string
}
export interface Payment {
  network: 'testnet'
  asset: 'USDC'
  merchant: string
  id: string
  reference: string
  total: string
  status:
    | 'allocating'
    | 'open'
    | 'signing'
    | 'pending'
    | 'settled'
    | 'expired'
    | 'cancelled'
    | 'failed'
    | 'unpaid'
  attempt: number
  expires: number
  confirmed: boolean
  canFulfill: boolean
  refunded: string
  refundPending: boolean
  hash?: string
  ledger?: number
}
export function createCrewCheckout(config: {
  apiKey: string
  origin: string
}): {
  createCheckout(order: Order): Promise<Payment & { url?: string }>
  getPayment(reference: string): Promise<Payment>
}
