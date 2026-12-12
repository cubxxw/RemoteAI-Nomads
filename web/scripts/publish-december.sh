#!/usr/bin/env bash
# One-time December 2026 release. Only --deploy can make remote changes.
set -euo pipefail
umask 077
mode=${1:---check}
case "$mode" in --deploy|--check) ;; *) echo 'Expected --check or --deploy' >&2; exit 2;; esac
root=$(git rev-parse --show-toplevel)
cfg="$root/web/wrangler.production.jsonc"
node -e 'if (+process.versions.node.split(".")[0]<24) throw Error("Node 24+ required")'
if [[ "$mode" == --deploy ]]; then
  test -s "$cfg" || { echo 'Missing web/wrangler.production.jsonc' >&2; exit 1; }
  git -C "$root" fetch origin main
  test "$(git -C "$root" rev-parse HEAD)" = "$(git -C "$root" rev-parse FETCH_HEAD)" || { echo 'Update to origin/main before publishing' >&2; exit 1; }
fi
# Work on committed files only. Leave local editorial data and previous builds alone.
work=$(mktemp -d "${TMPDIR:-/tmp}/nomads-december.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
git -C "$root" archive HEAD | tar -xf - -C "$work"
cd "$work/web"
npm ci --no-fund --no-audit
if [[ "$mode" == --deploy ]]; then
  cp "$cfg" wrangler.production.jsonc
  node scripts/verify-december.mjs --config
else
  node -e 'const fs=require("node:fs"),c=JSON.parse(fs.readFileSync("wrangler.production.example.jsonc")); c.vars.SITE_ORIGIN="https://roamorrow.com/nomads";fs.writeFileSync("wrangler.production.jsonc",JSON.stringify(c))'
fi
npm run data:bootstrap
# Preserve the configured exposure of the native assistant and the upstream redirects.
node scripts/release-manifest.mjs
npm run seo:check
npm run check >"$work/check.log" || { tail -50 "$work/check.log"; exit 1; }
tail -8 "$work/check.log"
wrangler=./node_modules/.bin/wrangler
flags=(--config wrangler.production.jsonc)
"$wrangler" deploy "${flags[@]}" --dry-run --outdir dist
if [[ "$mode" != --deploy ]]; then echo 'Dry run complete. No remote changes.'; exit 0; fi

mkdir -p "$root/web/.data/deploy"
backup=$(mktemp -d "$root/web/.data/deploy/2026-12.XXXXXXXX")
echo "Backup and release record: $backup"
cp .data/deploy/manifest.json "$backup/"
"$wrangler" d1 export DB "${flags[@]}" --remote --skip-confirmation --output "$backup/before.sql"
test -s "$backup/before.sql"
grep -q 'fx_rates' "$backup/before.sql"
grep -q 'chiang-mai' "$backup/before.sql"
# The SQL only inserts missing quotes. Do not re-run initial publication or reset tables.
"$wrangler" d1 execute DB "${flags[@]}" --remote --yes --file data/updates/2026-12-11-ecb.sql
"$wrangler" d1 execute DB "${flags[@]}" --remote --json --command \
  "SELECT quote, rate FROM fx_rates WHERE rate_date='2026-12-11' AND base='EUR' AND source_id='ecb:reference-fx'" >"$backup/quotes.json"
node --input-type=module - "$backup/quotes.json" <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
const rows=JSON.parse(fs.readFileSync(process.argv[2]))[0].results;
const {tables}=JSON.parse(gunzipSync(fs.readFileSync('data/public-catalog.json.gz')));
const expected=tables.find(t=>t.name==='fx_rates').rows.filter(r=>r[4]==='2026-12-11');
assert.equal(expected.length,29);
for(const [,base,quote,rate] of expected)assert.ok(base==='EUR' && rows.some(r=>r.quote===quote && r.rate===rate),'Rate mismatch: '+quote);
JS
"$wrangler" deploy "${flags[@]}"
node scripts/verify-december.mjs | tee "$backup/verified.txt"
