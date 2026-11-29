#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PT20_ROOT="$(cd "$ROOT/../.." && pwd)"
cd "$ROOT"
node --check src/engine.js
node --check src/assets.js
node --check src/quarterly-transactions.js
node --test tests/*.test.js
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp tests/fixtures/engine-baseline.js "$TMP/engine.js"
python3 patches/apply-17i-mixed-fuel-engine.py --root "$TMP" > "$TMP/first.json"
python3 patches/apply-17i-mixed-fuel-engine.py --root "$TMP" > "$TMP/second.json"
cmp "$TMP/engine.js" src/engine.js
grep -q 'already-applied' "$TMP/second.json"
cp tests/fixtures/assets.js.baseline "$TMP/assets.js"
cp tests/fixtures/quarterly-transactions.js.baseline "$TMP/quarterly-transactions.js"
node patches/apply-17i-hybrid-asset-patch.js --root "$TMP" >/dev/null
mkdir -p "$TMP/src"
cp "$TMP/assets.js" "$TMP/src/assets.js"
patch --silent -p1 -d "$TMP" < "$PT20_ROOT/patches/pt20-asset-energy-precision-and-price-profile.patch"
cmp "$TMP/src/assets.js" src/assets.js
cmp "$TMP/quarterly-transactions.js" src/quarterly-transactions.js
grep -q 'Keep sub-0.01 万元 precision per charge session' "$TMP/src/assets.js"
echo 'PT4+PT20_PATCHER_REPRODUCIBILITY: PASS'
