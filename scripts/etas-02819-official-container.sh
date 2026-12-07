#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
    prepare|build|verify)
        exec "$(dirname -- "${BASH_SOURCE[0]}")/etas-official-container-common.sh" 02819 "$@" ;;
    *) echo 'Usage: etas-02819-official-container.sh {prepare|build|verify}' >&2; exit 64 ;;
esac
