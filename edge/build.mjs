import { createHash } from 'node:crypto'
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
      'import {createRoot} from "react-dom/client";import "./app/styles.css";import Checkout from "./app/checkout";import Developers from "./app/developers/page";createRoot(document.getElementById("app")).render(location.pathname==="/developers"?<Developers/>:<Checkout/>)',
  },
  write: false,
  outdir: 'out',
  loader: { '.webp':'dataurl', '.woff2': 'dataurl' },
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
    'node:async_hooks': resolve('edge/async-hooks.mjs'),
    'node:crypto': resolve('edge/crypto.mjs'),
    'node:sqlite': resolve('edge/database.mjs'),
  },
  plugins: [
    {
      name: 'crew',
      setup(b) {
        b.onResolve({filter:/^crew:sdk/},args=>({path:args.path.slice(8),namespace:'sdk'}))
        b.onLoad({filter:/.*/,namespace:'sdk'},args=>({loader:'text',contents:readFileSync('public/sdk/crewcheckout.'+args.path,'utf8')}))
        b.onResolve({ filter: /^crew:html$/ }, () => ({
          path: 'html',
          namespace: 'page',
        }))
        b.onLoad({ filter: /.*/, namespace: 'page' }, () => ({
          loader: 'text',
          contents: html,
        }))
        b.onLoad({ filter: /[\\/](service|prototype)[\\/].*\.mjs$/ }, ({ path }) => {
          let s = readFileSync(path, 'utf8').replaceAll(
            "'@stellar/stellar-sdk'",
            "'@stellar/stellar-sdk/base'",
          )
          if (path.endsWith('/store.mjs') || path.endsWith('\\store.mjs'))
            s = s
              .replace(/^import .*from 'node:(fs|path)'\r?$/gm, '')
              .replace(
                /function installationKey[\s\S]*?function saleDetails/,
                "function installationKey(file){return Buffer.from(file.key,'hex')}\nfunction saleDetails",
              )
              .replace(
                /file = join\([\s\S]*?'crew\.sqlite',\s*\),/,
                'file,',
              )
              .replace(
                /  if \(file !== ':memory:' && !file\?\.data\)[\s\S]*?const db =/,
                '  const db =',
              )
          return { contents: s }
        })
      },
    },
  ],
})
const built = readFileSync(file, 'utf8')
const release = createHash('sha256').update(built).digest('hex').slice(0, 16)
writeFileSync(file, built.replaceAll('__CREW_RELEASE_HASH__', release))
console.log(file, readFileSync(file).length, release)
