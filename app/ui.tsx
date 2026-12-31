'use client'
import { useRef, useEffect, useState } from 'react'
import { X, Copy, Check, ExternalLink } from 'lucide-react'

import { money, issuer, decimal } from './core'

export function Mark() {
  return (
    <svg
      viewBox="0 0 54 40"
      width="44"
      height="34"
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M1 36 12 8h13L14 36zM17 36 30 4H18l1-3h17L22 36zM26 36 39 4h14L40 36z" />
    </svg>
  )
}
export function Logo() {
  return (
    <span className="logo">
      <Mark />
      CrewCheckout
    </span>
  )
}
export function Coin() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#2678ce" />
      <path
        d="M9 4.4a8.2 8.2 0 0 0 0 15.2m6 0a8.2 8.2 0 0 0 0-15.2M14.8 9.5c0-3-5.5-3-5.5 0s5.5 1.5 5.5 5-5.7 3-5.7-.2M12 6v1.3m0 9.5V18"
        fill="none"
        stroke="white"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}
export function Avatar({ i, name }: { i: number; name: string }) {
  return (
    <span className={'avatar a' + i}>
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase() || i + 1}
    </span>
  )
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <div className="spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function CopyButton({
  value,
  label = 'Copy',
}: {
  value: string
  label?: string
}) {
  const [copied, set] = useState(false)
  return (
    <button
      type="button"
      className="sub"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1800)
        } catch {
          window.prompt('Copy this value', value)
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? 'Copied' : label}
    </button>
  )
}
const records = [
  [
    'Mixed payment',
    '10 USDC',
    'Settled',
    '6378730',
    '8c5ec553aff64d331ed3c60d53430515f9965c3001a447ce46bb43bd5e0550d2',
    'Two browser sessions used test SDK signers. One sent 4 USDC and the other spent 2.7852650 XLM to deliver 6 USDC.',
    '200',
  ],
  [
    'Spending limit',
    '0 CREWUSD',
    'Failed',
    '6373011',
    '6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0',
    'The final conversion needed 16 XLM against a 13 XLM cap. All three payments rolled back. CREWUSD is a self-issued training asset.',
    '300',
  ],
  [
    'Shared liquidity',
    '0 CREWUSD',
    'Failed',
    '6370088',
    'f92bd3f06871d7d38b84da4c7ac70fb35c8a7c00329bc7d856f922dcbfd2486f',
    'Two quotes needed six units together, but only four were available. Neither payment settled. CREWUSD is a self-issued training asset.',
    '200',
  ],
]
export function Records() {
  const [i, set] = useState(0)
  const [title, amount, status, ledger, hash, message, fee] = records[i]
  return (
    <>
      <p>Recorded Stellar testnet experiments · Dec 21–22, 2026</p>
      <div className="options">
        {records.map(([name], j) => (
          <button key={name} aria-pressed={i === j} onClick={() => set(j)}>
            {name}
          </button>
        ))}
      </div>
      <div className="box">
        <div className="spread">
          <b>{title}</b>
          <span className="pill">{status}</span>
        </div>
        <h2>{amount} received</h2>
        <p>{message}</p>
        <p>Network fee · {decimal(BigInt(fee))} XLM</p>
        <details className="assetInfo">
          <summary>Asset issuer and transaction details</summary>
          <small>
            Historical SDK test · {i === 0 ? 'Test USDC' : 'Training asset'}{' '}
            issuer
          </small>
          <code>
            {
              [
                issuer,
                'GAABW4KG2OW3YPGUESMV5FSUSAQZR42IZSSJDEAHMTQWBSG7JHQ7H3L5',
                'GAWVJ5MVN462BWGNLTPPTFF3ZNGV722HR26F35NGGPTZO7AHR2QL4H6C',
              ][i]
            }
          </code>
          <span>
            Ledger {ledger} · {fee} stroops
          </span>
        </details>
      </div>
      <a
        className="primary"
        target="_blank"
        rel="noreferrer"
        href={'https://horizon-testnet.stellar.org/transactions/' + hash}
      >
        Inspect transaction <ExternalLink />
      </a>
    </>
  )
}

export function OrderPaper({
  title,
  merchant,
  reference,
  total,
  preview = false,
  personal = false,
}: {
  title: string
  merchant: string
  reference: string
  total: string
  preview?: boolean
  personal?: boolean
}) {
  return (
    <div className="orderPaper">
      <div>
        {preview && <small>PREVIEW</small>}
        <Mark />
        <p>{merchant || 'Seller'}</p>
        <h2>{title || 'Your order'}</h2>
        <small>{reference}</small>
        <div className="spread">
          <b>{personal ? 'Payment total' : 'Order total'}</b>
          <b>{total ? money(total) + ' USDC' : '—'}</b>
        </div>
        {preview && <p>Pay in full or split with friends</p>}
      </div>
    </div>
  )
}
