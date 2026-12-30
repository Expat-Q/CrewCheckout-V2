// The key identifies the network and wallet. Never retain signed envelopes or memos.
export type Withdrawal = { hash: string; sequence: string; maxTime: number }
export function readWithdrawal(key: string): Withdrawal | null {
  const raw = localStorage.getItem(key)
  if (raw === null) return null
  const { hash, sequence, maxTime } = JSON.parse(raw)
  if (
    typeof hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    typeof sequence !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(sequence) ||
    !Number.isSafeInteger(maxTime) ||
    maxTime <= 0
  )
    throw Error('Invalid saved withdrawal.')
  return { hash, sequence, maxTime }
}

export function reserveWithdrawal(key: string, record: Withdrawal) {
  if (readWithdrawal(key)) throw Error('Check your previous payment first.')
  localStorage.setItem(key, JSON.stringify(record))
  if (readWithdrawal(key)?.hash !== record.hash)
    throw Error('Unable to save your pending payment.')
}
