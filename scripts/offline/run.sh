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
cd "$temp"
port=$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
node -r "$root/scripts/offline/horizon.cjs" node_modules/.bin/next start -H 127.0.0.1 -p "$port" &
server=$!
sleep 2
kill -0 "$server"
node "$root/scripts/offline/design.mjs" "$port"
node "$root/scripts/offline/walk.mjs" "$port"
node "$root/scripts/offline/walk.mjs" "$port" --solo
node "$root/scripts/offline/walk.mjs" "$port" --organizer
node "$root/scripts/offline/walk.mjs" "$port" --direct
node "$root/scripts/offline/links.mjs" "$port"
node "$root/scripts/offline/walk.mjs" "$port" --manage
