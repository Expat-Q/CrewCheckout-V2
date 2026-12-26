import { DeviceCheck, SetupSteps } from './wallet-check'
import { CopyButton } from './ui'
import { deliveryMode } from './invites'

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
  return (
    <div className="setupBox">
      {live && <DeviceCheck />}
      {payer && live && <ResumeLink />}
      {live && <SetupSteps payer={payer} />}
      <p>
        {payer
          ? 'Each person uses their own wallet. Joining proves ownership. Return to the same invite when signing starts.'
          : 'Verify your receiving wallet to issue orders. Keep your seller link private.'}
      </p>
    </div>
  )
}
export function Guide({ role, demo }: { role?: number; demo: boolean }) {
  const payer = role !== undefined && role >= 0
  return (
    <>
      <p>
        {demo
          ? 'This practice order uses simulated wallets and payments. Follow the next action to see the same order from each person’s perspective.'
          : 'Keep this page private. To resume, reopen your latest invitation, including the part after #.'}
      </p>
      {role === -2 ? (
        <>
          <h3>Coordinate the group</h3>
          <p>
            Pay in full or assign one share per wallet. Use Pay my share beside
            your name and send each friend a private invitation. Confirm
            everyone is online before starting the signing timer.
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
            Send the checkout link to one trusted customer. To resume on another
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
