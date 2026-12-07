#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
    prepare|build|verify)
        exec "$(dirname -- "${BASH_SOURCE[0]}")/etas-official-container-common.sh" 02811 "$@" ;;
    *) echo 'Usage: etas-02811-official-container.sh {prepare|build|verify}' >&2; exit 64 ;;
esac
