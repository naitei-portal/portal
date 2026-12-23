#!/bin/sh
# すべての試験を同時に動かす。使い方： PUPPETEER=... OUT=... sh test/run.sh
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); pids=""
node test/api.test.js > "$T/api" 2>&1 & pids="$pids $!"
for p in issue edit people mobile; do node test/ui.test.js $p > "$T/$p" 2>&1 & pids="$pids $!"; done
rc=0; for i in $pids; do wait "$i" || rc=1; done
for p in api issue edit people mobile; do echo "== $p"; grep -v '^    at' "$T/$p" | tail -12; done
exit $rc
