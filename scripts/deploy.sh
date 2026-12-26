#!/usr/bin/env bash
# Runs on the Sprite: fetches the latest code, builds it and restarts the page.
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci --no-audit --no-fund
npm run build
if sprite-env services list 2>/dev/null | grep -q '"http"'; then sprite-env services restart http; fi
