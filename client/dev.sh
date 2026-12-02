#!/bin/sh
set -eu

# An absolute invocation can recover even when the terminal's old mount is gone.
CDPATH= cd -P -- "$(dirname -- "$0")"
export npm_config_cache="$PWD/.next-dev/npm-cache"
export XDG_CACHE_HOME="$PWD/.next-dev/cache"
export XDG_CONFIG_HOME="$PWD/.next-dev/config"
export TMPDIR="$PWD/.next-dev/tmp"
mkdir -p "$TMPDIR"

exec npm run dev -- "$@"
