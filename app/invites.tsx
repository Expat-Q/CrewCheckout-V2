import { useState } from 'react'
import {
  ArrowRight,
  Share2,
  RefreshCw,
  LockKeyhole,
  Link2,
  Copy,
  Check,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { money, short, type Share } from './core'
import { Dialog } from './ui'

export function deliveryMode() {
  const host = location.hostname.toLowerCase().replace(/\.$/, '')
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    host === '[::]' ||
    host === '0.0.0.0' ||
    (host.startsWith('127.') && /^\d+(?:\.\d+){3}$/.test(host))
  )
    return 'local'
  return location.protocol === 'https:' && window.isSecureContext
    ? 'hosted'
    : 'insecure'
}

function PrivateShare({
  url,
  text,
  name,
  report,
  reminder,
}: {
  url: string
  text: string
  name: string
  report?: (result: string) => void
  reminder?: string
}) {
  const [error, warn] = useState('')
  const [copied, mark] = useState('')
  function copy(value: string, label: string) {
    return (
      <button
        className="sub"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            mark(label)
            report?.(label === 'Copy reminder' ? 'Reminder copied' : 'Copied')
          } catch {
            window.prompt('Copy this private message', value)
          }
        }}
      >
        {copied === label ? (
          <>
            <Check />
            Copied
          </>
        ) : (
          <>
            <Copy />
            {label}
          </>
        )}
      </button>
    )
  }
  const mode = deliveryMode()
  const local = mode === 'local'
  if (mode === 'insecure')
    return (
      <p role="alert">
        Open this checkout over HTTPS before sending invitations. This
        connection cannot support the wallet handoff.
      </p>
    )
  const canShare = !local && typeof navigator.share === 'function'
  return (
    <>
      {!local && (
        <div className="qr">
          <QRCodeSVG
            value={url}
            size={212}
            level="M"
            marginSize={4}
            title={'Private link for ' + name}
          />
        </div>
      )}
      <code className="inviteURL">{url}</code>
      <p className="localNote">
        {local
          ? 'Local test only. Open the link in another browser profile on this computer.'
          : 'Send directly to ' +
            name +
            ' or show this QR code in person. Verify ' +
            location.host +
            ' when opening it. Keep this link out of group chats.'}
      </p>
      {!local && reminder && (
        <small>
          Scanning opens the checkout. Buyers still need a browser with Varial
          to join and later sign.
        </small>
      )}
      <div className="shareWays">
        {copy(url, 'Copy link')}
        {canShare ? (
          <button
            className="sub"
            onClick={async () => {
              try {
                await navigator.share({ title: 'CrewCheckout', text, url })
                mark('Shared')
                report?.('Shared')
              } catch (e) {
                if ((e as Error).name !== 'AbortError')
                  warn('Sharing is unavailable. Copy the link instead.')
              }
            }}
          >
            <Share2 />
            Share privately
          </button>
        ) : (
          copy(text + '\n' + url, 'Copy message')
        )}
      </div>
      {reminder && copy(reminder + '\n' + url, 'Copy reminder')}
      {copied && (
        <small role="status">
          {copied === 'Shared' ? 'Share sheet completed.' : 'Copied locally.'}{' '}
          Delivery is unconfirmed.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
export function LeaderShare({
  url,
  title,
  total,
  close,
}: {
  url: string
  title: string
  total: string
  close: () => void
}) {
  return (
    <Dialog title="Invite your group leader" close={close}>
      <p>
        Choose one trusted person to divide {money(total)} USDC and invite the
        payers. They can include themselves in the split. Anyone with this link
        can manage the group.
      </p>
      <PrivateShare
        name="the group leader"
        text={
          'Please organize the split for ' +
          title +
          ' · ' +
          money(total) +
          ' test USDC. Use this private link to assign shares and send individual invites. Do not forward it.'
        }
        url={url}
      />
    </Dialog>
  )
}
export function Invitation({
  share,
  title,
  url,
  close,
  preview,
  replace,
  busy,
  locked,
  report,
  feeLine,
  deadline,
}: {
  share: Share
  title: string
  url?: string
  close: () => void
  preview: () => void
  replace: () => void
  busy: boolean
  locked: boolean
  report: (result: string) => void
  feeLine: string
  deadline: string
}) {
  const [confirm, ask] = useState(false)
  const { name, amount, expected } = share
  const text =
    'Hi ' +
    name +
    ', your share for ' +
    title +
    ' is ' +
    money(amount) +
    ' USDC on Stellar testnet. ' +
    (locked
      ? 'Everyone has joined. Open your original invite now to review and sign.'
      : 'Join with your wallet, then reopen this link when the leader starts signing.') +
    ' ' +
    feeLine +
    ' ' +
    (locked ? 'Sign by ' : 'Join before ') +
    deadline +
    '. Use Varial on Stellar Testnet. Keep your link private.'
  const hint =
    share.address && url
      ? 'Joined with ' + short(share.address)
      : share.joined
        ? 'Joined'
        : expected
          ? 'Reserved for ' + short(expected)
          : 'The first wallet to prove control claims this share.'
  return (
    <Dialog
      title={confirm ? 'Replace this invite?' : 'Invite ' + name}
      close={() => !busy && close()}
    >
      {confirm ? (
        <>
          <p>
            This disables {name}’s current link and clears their wallet
            selection. Their amount and wallet restriction stay the same. Other
            invitations stay valid.
          </p>
          <button className="primary" disabled={busy} onClick={replace}>
            {busy ? 'Replacing…' : 'Replace private link'}
          </button>
          <button className="sub" disabled={busy} onClick={() => ask(false)}>
            Keep current link
          </button>
        </>
      ) : (
        <>
          <div className="box inviteSummary">
            <b>
              {title} · {money(amount)} USDC
            </b>
            <span>
              {expected ? <LockKeyhole /> : <Link2 />}
              {hint}
            </span>
          </div>
          {url ? (
            <>
              <PrivateShare
                url={url}
                text={text}
                name={name}
                report={report}
                reminder={share.signed ? undefined : 'Reminder · ' + text}
              />
              <small>
                Send again using the same link. Copying or sharing does not
                confirm that a person opened it.
              </small>
              <a
                className="primary"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                I’m {name} · Open my share <ArrowRight />
              </a>
            </>
          ) : (
            <>
              <div className="sampleMessage">
                <small>Private message preview</small>
                <p>{text}</p>
                <button className="primary" onClick={preview}>
                  Open as {name}
                  <ArrowRight />
                </button>
              </div>
              <p>
                The demo stays on this device. The testnet app generates a
                different private link for each person.
              </p>
            </>
          )}
          {!locked && (
            <button
              className="text violet"
              disabled={busy}
              onClick={() => ask(true)}
            >
              <RefreshCw />
              Revoke & replace link
            </button>
          )}
        </>
      )}
    </Dialog>
  )
}
