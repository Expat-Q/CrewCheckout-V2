#!/usr/bin/env bash
set -eu
: "${CHROME_PATH:?Set CHROME_PATH to an absolute Chromium executable}"
root=$(pwd)
temp=$(mktemp -d)
server=''
function cleanupCheckoutTest() {
  if [ -n "$server" ]; then kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; fi
  rm -rf -- "$temp"
}
trap cleanupCheckoutTest EXIT
ln -s "$root/.next" "$temp/.next"
ln -s "$root/node_modules" "$temp/node_modules"
cp package.json next.config.mjs "$temp/"
ln -s "$root/scripts" "$temp/scripts"
cd "$temp"
port=$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
PORT="$port" CREW_BIND=127.0.0.1 node "$root/scripts/pilot.mjs" &
server=$!
sleep 2
node -e "fetch('http://127.0.0.1:$port/api/health').then(r=>{if(!r.ok)process.exit(1);console.log('Pilot ready')})"
kill -0 "$server"
node "$root/scripts/browser-testnet.mjs" "$port"
