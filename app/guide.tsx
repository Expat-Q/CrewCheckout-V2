import { useEffect, useState } from 'react'
import { net } from './core'
import { CopyButton } from './ui'
import { deliveryMode } from './invites'

const checks = {
  checking: 'Looking for Varial…',
  missing: 'Varial is unavailable in this browser.',
  ready: 'Varial detected on Stellar Testnet.',
  network: 'Switch Varial to Stellar Testnet.',
  locked: 'Unlock Varial and check the selected network.',
  insecure: 'Open the original HTTPS link to use your wallet.',
}

function ResumeLink() {
  // Only ever offer to copy a payer credential. Skip tracking parameters.
  if (!/^#pay\/[A-Za-z0-9_-]{32}\/[A-Za-z0-9_-]{32}$/.test(location.hash))
    return null
  const mode = deliveryMode()
  return mode === 'hosted' ? (
    <div className="deviceMove">
      <strong>Moving to a different device?</strong>
      <p>
        Transfer the full link privately to your own browser with Varial. Use
        the same account if you already joined. Check the address and amount
        again before signing.
      </p>
      <CopyButton
        label="Copy my private link"
        value={location.origin + location.pathname + location.hash}
      />
      <small>
        Anyone with this link could claim an unrestricted, unclaimed share.
      </small>
    </div>
  ) : (
    <p>
      {mode === 'local'
        ? 'This link works only on this computer. Open it in another profile with your wallet.'
        : 'Ask your group leader for a secure HTTPS invitation.'}
    </p>
  )
}

export function Setup({ payer, live }: { payer: boolean; live: boolean }) {
  const [state, show] = useState<keyof typeof checks>('checking')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!live) return
    let closed = false
    async function detect(): Promise<keyof typeof checks> {
      if (!window.isSecureContext) return 'insecure'
      const api = await import('@stellar/varial-sdk')
      if (!(await api.isConnected()).isConnected) return 'missing'
      const network = await api.getNetwork()
      if (!network.networkPassphrase) return 'locked'
      return network.networkPassphrase === net ? 'ready' : 'network'
    }
    const timer = window.setTimeout(() => {
      closed = true
      show('locked')
    }, 4500)
    detect()
      .then((next) => {
        if (!closed) show(next)
      })
      .catch(() => {
        if (!closed) show('locked')
      })
      .finally(() => window.clearTimeout(timer))
    return () => {
      closed = true
      window.clearTimeout(timer)
    }
  }, [live, attempt])
  return (
    <div className="setupBox">
      {live && (
        <div className="deviceCheck">
          <b role="status">{checks[state]}</b>
          {state !== 'ready' &&
            state !== 'checking' &&
            state !== 'insecure' && (
              <>
                <p>
                  Open the link in your regular browser outside the messaging
                  app. Enable the Varial extension in a supported desktop
                  browser and select Stellar Testnet.
                </p>
                <button
                  className="text violet"
                  onClick={() => {
                    show('checking')
                    retry((n) => n + 1)
                  }}
                >
                  Check again
                </button>
              </>
            )}
        </div>
      )}
      {payer && live && <ResumeLink />}
      <ol>
        <li>
          Use a separate testnet wallet for each buyer and for the seller. Never
          share recovery words.
        </li>
        <li>
          {payer
            ? 'Pay in test USDC or set an XLM limit. The first wallet also pays the network fee.'
            : 'Allow enough room to receive the full amount in test USDC.'}{' '}
          A trustline lets your wallet hold this specific USDC asset.
        </li>
        <li>
          {payer
            ? 'Joining proves wallet ownership. It reserves no funds. Return to the same invite when the leader starts signing.'
            : 'Verify your receiving wallet to issue orders. Keep your seller link private.'}
        </li>
      </ol>
    </div>
  )
}
export function Guide({ role, demo }: { role?: number; demo: boolean }) {
  const payer = role !== undefined && role >= 0
  return (
    <>
      <p>
        {demo
          ? 'This practice order uses simulated wallets and payments. Use the role selector to play every part.'
          : 'Keep this page private. To resume, reopen your latest invitation, including the part after #.'}
      </p>
      {role === -2 ? (
        <>
          <h3>Coordinate the group</h3>
          <p>
            Assign one share per wallet. Send each link separately. Include
            yourself if you plan to pay. Confirm everyone is online before
            starting the signing timer.
          </p>
          <p>
            A copied link only means it was copied. Check who joined and follow
            up privately. If your setup link is lost, ask the seller to resend
            it.
          </p>
        </>
      ) : role === -1 ? (
        <>
          <h3>Manage the booking</h3>
          <p>
            Give the setup link to one trusted leader. To resume on another
            device, open My orders and verify the original receiving wallet.
            Confirm settlement before issuing tickets, then record delivery
            once.
          </p>
        </>
      ) : (
        <>
          <h3>Join now, sign together</h3>
          <p>
            Check the seller, support details and your amount. If anything looks
            wrong, ask the group leader to correct it before signing. Everyone
            has up to five minutes from the leader’s start, limited by the order
            deadline.
          </p>
          <p>
            If you lose your invite, ask the leader to resend it privately.
            Reconnect the same wallet. While payment is being checked, avoid
            paying again.
          </p>
        </>
      )}
      {(payer || role === -1) && <Setup live={!demo} payer={payer} />}
    </>
  )
}
