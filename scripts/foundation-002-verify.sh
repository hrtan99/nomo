#!/usr/bin/env bash
set -euo pipefail
readonly project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
bash "${project_root}/scripts/foundation-001-verify.sh"
if [[ -n "${NOMO_STATIC_REPORT_OUT:-}" ]]; then
    printf '%s\n' 'STATIC ONLY foundation conversation runtime cases not executed'
else
    timeout 180 python3 -B "${project_root}/tests/foundation_conversation_probe.py"
fi
