import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import * as sdk from '@stellar/stellar-sdk'
import {verifyReply, combine} from '../prototype/signatures.mjs'
import {fixture} from './fixture.mjs'

export function walletTest(a,b) {
  const data = {a, b, merchant:sdk.Keypair.random().publicKey(), issuer:sdk.Keypair.random().publicKey(),
    expires: Math.floor(Date.now()/1000)+300}
  const {unsigned, hash} = fixture(sdk, data)
  const fixtureData = {...data, unsigned, hash}
  const received = {}
  const status = () => ({hash,count:Object.keys(received).length})
  const accept = ({address,signed}) => {
    if (Object.hasOwn(received,address)) throw Error('Duplicate reply')
    verifyReply(unsigned, hash, address, signed)
    if (status().count === 1) {
      // Validate the complete set. Never transmit or persist the combined envelope.
      combine(unsigned,hash,{...received,[address]:signed})
    }
    received[address] = signed
    return status()
  }
  return {fixtureData,status,accept}
}

if (import.meta.main) {
  const test = walletTest(...process.argv.slice(2))
  const host = '127.0.0.1:4727'
  const files = new Map(Object.entries({
    '/':'index.html','/style.css':'style.css','/client.mjs':'client.mjs','/fixture.mjs':'fixture.mjs',
    '/wallet.js':'node_modules/@stellar/varial-sdk/build/index.min.js',
    '/stellar.js':'../node_modules/@stellar/stellar-sdk/dist/stellar-sdk.min.js'
  }).map(([path,file])=>[path,readFileSync(new URL(file,import.meta.url))]))
  createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Type','application/json')
    const path = req.url
    try {
      if (req.headers.host !== host) throw Error()
      if (req.method === 'GET') {
        if (files.has(path)) {
          res.setHeader('Content-Type',path==='/'?'text/html; charset=utf-8':path==='/style.css'?'text/css':'text/javascript')
          return res.end(files.get(path))
        }
        if (path === '/fixture') return res.end(JSON.stringify(test.fixtureData))
        if (path === '/status') return res.end(JSON.stringify(test.status()))
      }
      if (req.method === 'POST' && path === '/signature' && req.headers.origin === 'http://'+host &&
          req.headers['content-type'] === 'application/json') {
        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (body.length > 10000) throw Error()
        }
        const result = test.accept(JSON.parse(body))
        console.log(result.count + '/2 verified for',result.hash)
        return res.end(JSON.stringify(result))
      }
      res.writeHead(404).end()
    } catch { res.writeHead(400).end() }
  }).listen(4727,'127.0.0.1',() => console.log('http://'+host, test.fixtureData.hash))
}
