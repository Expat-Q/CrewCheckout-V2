import { useState } from 'react'
import {
  ArrowRight,
  Share2,
  RefreshCw,
  LockKeyhole,
  Link2,
  Copy,
  Check,
  QrCode,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { assetLabel, money, networkLabel, short, type Share } from './core'
import { Dialog } from './ui'
import './sharing.css'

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
        className={label === 'Copy link' ? 'primary' : 'sub'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            warn('')
            mark(label)
            report?.(label === 'Copy reminder' ? 'Reminder copied' : 'Copied')
          } catch {
            window.prompt('Copy for ' + name, value)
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
    <div className="privateDelivery">
      <p className="localNote">
        {local ? (
          'Local test only. Open in another browser profile on this computer.'
        ) : (
          <>
            Only for <bdi>{name}</bdi>. Keep this link out of group chats.
          </>
        )}
      </p>
      <code className="inviteURL" tabIndex={0}>
        {url}
      </code>
      <div className="shareWays">
        {copy(url, 'Copy link')}
        {canShare ? (
          <button
            className="sub"
            onClick={async () => {
              try {
                await navigator.share({ title: 'CrewCheckout', text, url })
                warn('')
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

      {copied && (
        <small role="status">
          {copied === 'Shared'
            ? 'Share sheet closed. Confirm delivery with ' + name + '.'
            : 'Copied. Paste it into a private chat with ' + name + '.'}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {!local && (
        <details>
          <summary>
            <QrCode /> Show QR code
          </summary>
          <div className="qr">
            <QRCodeSVG
              value={url}
              size={212}
              level="M"
              marginSize={4}
              title={'Private link for ' + name}
            />
          </div>
          <small>
            Show only to <bdi>{name}</bdi>. Check that the link opens{' '}
            {location.host}. Payers can sign with a Passkey wallet or Varial.
          </small>
        </details>
      )}
      {reminder && copy(reminder + '\n' + url, 'Copy reminder')}
    </div>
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
    <Dialog title="Send the checkout to your customer" close={close}>
      <p>
        Send this to one trusted customer. They can pay {money(total)} USDC or
        split with friends. Anyone with the link can manage the split.
      </p>
      <PrivateShare
        name="your customer"
        text={
          'Your checkout for ' +
          title +
          ' · ' +
          money(total) +
          ' ' +
          assetLabel +
          '. Open your private link to pay in full or split with friends. Keep this organizer link private. Each friend gets a different link.'
        }
        url={url}
      />
    </Dialog>
  )
}
export function Invitation({
  collection,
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
  collection?: boolean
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
    ' ' +
    assetLabel +
    ' on ' +
    networkLabel +
    '. ' +
    (locked
      ? 'Everyone has joined. Open your original invite now to review and sign.'
      : 'Join with your wallet, then reopen this link when the leader starts signing.') +
    ' ' +
    feeLine +
    ' ' +
    (locked ? 'Sign by ' : 'Join before ') +
    deadline +
    '. Use a Stellar Testnet wallet. Keep your link private.'
  const hint =
    share.address && url
      ? 'Joined with ' + short(share.address)
      : share.joined
        ? 'Joined'
        : expected
          ? 'Reserved for ' + short(expected)
          : 'The first eligible wallet to join claims this share.'
  return (
    <Dialog
      title={confirm ? 'Replace this invite?' : 'Invite ' + name}
      close={close}
    >
      {confirm ? (
        <>
          <p>
            This disables {name}’s current link and clears their wallet
            selection. Their share and any wallet restriction stay the same.
            Other invitations stay valid. Send the new link to {name} so they
            can join.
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
            <small>
              {locked ? 'Sign by ' : 'Join before '}
              {deadline}
            </small>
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
              {!collection && !locked && !share.address && !share.joined && (
                <small>
                  Is this your share? Close this window and choose your name
                  under “Are you paying too?”
                </small>
              )}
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
