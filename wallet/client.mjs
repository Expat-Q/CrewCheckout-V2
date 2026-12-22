import { fixture } from './fixture.mjs'

const byId = id => document.getElementById(id)
const info = text => { byId('feedback').textContent = text }
const connect = byId('connect'), sign = byId('sign')
const api = window.freighterApi, sdk = window.StellarSdk
const request = async (path, options) => {
  const result = await fetch(path, options)
  if (!result.ok) throw Error('Local verifier rejected the request. Check status and expiration.')
  return result.json()
}
function row(label, value) {
  const term = document.createElement('dt'), detail = document.createElement('dd')
  term.textContent = label
  detail.textContent = value
  byId('details').append(term, detail)
}
async function start() {
  const data = await request('/fixture')
  const { a, b, merchant, issuer, expires } = data
  const { hash, unsigned } = fixture(sdk, data)
  if (hash !== data.hash || unsigned !== data.unsigned) throw Error('Transaction mismatch.')
  row('A pays 4 CREWUSD directly and covers a fee of 200 stroops', a)
  row('B pays up to 15 XLM to deliver exactly 6 CREWUSD with no intermediate assets', b)
  row('Merchant', merchant)
  row('Training asset issuer', issuer)
  row('Test hash · sequence 1 · no memo', hash)
  row('Expires', new Date(expires*1000).toISOString())
  const refresh = async () => {
    const status = await request('/status')
    if (status.hash !== hash || Date.now() >= expires*1000 || status.count === 2) {
      connect.disabled = sign.disabled = true
      clearInterval(timer)
      if (status.hash !== hash) throw Error('Server restarted. Reload both profiles.')
    }
    byId('group').textContent = status.count === 2 ? '2 of 2 signatures verified and combined locally. No submission.'
      : Date.now() >= expires*1000 ? 'Signing expired. Restart the test.' : status.count+' of 2 signatures verified'
  }
  const timer = setInterval(() => refresh().catch(e => info(e.message)), 2500)
  info('Use a separate browser profile for each test wallet.')
  connect.disabled = false
  await refresh()
  let address
  async function checkWallet() {
    const network = await api.getNetwork()
    if (network.error || network.networkPassphrase !== sdk.Networks.TESTNET)
      throw Error('Select Stellar Testnet in your extension, then reconnect.')
    const current = await api.getAddress()
    if (current.error || current.address !== address || ![a,b].includes(address))
      throw Error('Connect the expected test account A or B.')
    fixture(sdk, data)
  }
  connect.onclick = async () => {
    connect.disabled = sign.disabled = true
    try {
      const detected = await api.isConnected()
      if (!detected.isConnected || detected.error) throw Error('Varial extension unavailable in this profile.')
      const access = await api.requestAccess()
      if (access.error) throw Error('Wallet access declined or unavailable.')
      address = access.address
      await checkWallet()
      info('Connected as '+(address === a ? 'A' : 'B')+'. Check the wallet prompt matches every operation above.')
      sign.disabled = false
    } catch (error) { info(error.message); connect.disabled = false }
  }
  sign.onclick = async () => {
    sign.disabled = true
    try {
      await checkWallet()
      const reply = await api.signTransaction(unsigned, { networkPassphrase: sdk.Networks.TESTNET, address })
      if (reply.error || !reply.signedTxXdr || reply.signerAddress !== address)
        throw Error('Signing cancelled, unavailable or wrong signer.')
      await checkWallet()
      await request('/signature', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({address, signed:reply.signedTxXdr})})
      info('Signature accepted by the local verifier.')
      await refresh()
    } catch (error) { info(error.message); connect.disabled = false }
  }
}
start().catch(e => info(e.message))
