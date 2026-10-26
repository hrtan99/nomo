#!/usr/bin/env bash
set -euo pipefail
readonly project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
python3 -B "${project_root}/tests/normal_graph_identity.py"
if [[ -n "${NOMO_STATIC_REPORT_OUT:-}" || -n "${NOMO_STATIC_REPORT_IN:-}" ]]; then
    python3 -B "${project_root}/tests/retained_static.py" env --root "${project_root}" \
        --observer scripts/foundation-001-verify.sh --label foundation-shell \
        --case shell-check -- check "${project_root}"
    python3 -B "${project_root}/tests/retained_static.py" env --root "${project_root}" \
        --observer scripts/foundation-001-verify.sh --label foundation-shell \
        --case shell-check-all -- check --all "${project_root}"
    python3 -B "${project_root}/tests/retained_static.py" env --root "${project_root}" \
        --observer scripts/foundation-001-verify.sh --label foundation-shell \
        --case shell-effects -- effects "${project_root}"
else
    etas check "${project_root}"
    etas check --all "${project_root}"
    etas effects "${project_root}"
fi
timeout 180 python3 -B "${project_root}/tests/foundation_probe.py"
python3 -B "${project_root}/scripts/count-sloc.py"
