#!/usr/bin/env bash
# build/generate-icons.sh
#
# Regenerate every Tauri-bundled icon size from a single source PNG.
# Usage:  bash build/generate-icons.sh [path/to/source.png]
#
# Default source is src-tauri/icons/icon.png (1024x1024 recommended).
# Requires the @tauri-apps/cli to be installed (`npm i -D @tauri-apps/cli`)
# — the `tauri icon` subcommand ships with it.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="${1:-$ROOT/src-tauri/icons/icon.png}"

if [ ! -f "$SOURCE" ]; then
  echo "error: source icon not found at $SOURCE" >&2
  echo "place a 1024x1024 PNG there (or pass its path as the first arg)." >&2
  exit 1
fi

echo "==> generating Tauri icon set from $SOURCE"
cd "$ROOT"
npx --no-install tauri icon "$SOURCE" \
  --output "$ROOT/src-tauri/icons" \
  || npx tauri icon "$SOURCE" --output "$ROOT/src-tauri/icons"

echo "==> done. icons written to $ROOT/src-tauri/icons"
