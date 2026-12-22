import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const target = resolve(process.argv[2] || 'dist/worker')
mkdirSync(target, { recursive: true })
const options = {
  bundle: true,
  platform: 'browser',
  format: 'esm',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  jsx: 'automatic',
}
const app = await build({
  ...options,
  format: 'iife',
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents:
      'import {createRoot} from "react-dom/client";import "./app/styles.css";import Checkout from "./app/checkout";createRoot(document.getElementById("app")).render(<Checkout/>)',
  },
  write: false,
  outdir: 'out',
  loader: { '.woff2': 'dataurl' },
})
const [js, css] = ['js', 'css'].map(
  (ext) => app.outputFiles.find((x) => x.path.endsWith('.' + ext)).text,
)
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CrewCheckout · Stellar testnet</title><style>' +
  css +
  '</style></head><body><div id="app"></div><script>' +
  js.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
const file = resolve(target, 'index.js')
await build({
  ...options,
  entryPoints: ['edge/worker.mjs'],
  outfile: file,
  inject: [resolve('edge/crypto.mjs')],
  alias: {
    'node:crypto': resolve('edge/crypto.mjs'),
    'node:sqlite': resolve('edge/database.mjs'),
  },
  plugins: [
    {
      name: 'crew',
      setup(b) {
        b.onResolve({ filter: /^crew:html$/ }, () => ({
          path: 'html',
          namespace: 'page',
        }))
        b.onLoad({ filter: /.*/, namespace: 'page' }, () => ({
          loader: 'text',
          contents: html,
        }))
        b.onLoad({ filter: /\/(service|prototype)\/.*\.mjs$/ }, ({ path }) => {
          let s = readFileSync(path, 'utf8').replaceAll(
            "'@stellar/stellar-sdk'",
            "'@stellar/stellar-sdk/base'",
          )
          if (path.endsWith('/store.mjs'))
            s = s
              .replace(/^import .*from 'node:(fs|path)'$/gm, '')
              .replace(
                /function installationKey[\s\S]*?function saleDetails/,
                "function installationKey(file){return Buffer.from(file.key,'hex')}\nfunction saleDetails",
              )
              .replace(
                "file = join(process.cwd(), 'local', 'crew.sqlite'),",
                'file,',
              )
              .replace(
                /  if \(file !== ':memory:'\)[\s\S]*?const db =/,
                '  const db =',
              )
          if (path.endsWith('/identity.mjs'))
            s = s
              .replace('const pending = new Map()', '')
              .replace(
                'challenge(intent, signer, origin)',
                'challenge(intent, signer, origin,pending)',
              )
              .replace(
                'verify(intent, proof, origin, expectedAddress)',
                'verify(intent, proof, origin, expectedAddress,pending)',
              )
          if (path.endsWith('/gateway.mjs'))
            s = s
              .replace(
                'now = Date.now) {',
                'now = Date.now,sessions,pending) {',
              )
              .replace('const sessions = new Map()', '')
              .replace('data.signer, origin)', 'data.signer, origin,pending)')
              .replace(
                /verify\(intent, proof, origin, ([\w.]+)\)/g,
                'verify(intent, proof, origin, $1,pending)',
              )
          return { contents: s }
        })
      },
    },
  ],
})
console.log(file, readFileSync(file).length)
