#!/usr/bin/env bash
set -euo pipefail

readonly project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
label="${1:-}"
case "$label" in
    02413|0250|0262|0264|0271|0273|0275|0276|0279|0284|0286|0287|02811|02813|02819|0300|0301|0302|0303) target=etas-0230 ;;
    *) echo 'This checkout supports Etas 0.24.13, 0.25.0, 0.26.2, 0.26.4, 0.27.1, 0.27.3, 0.27.5 0.27.6, 0.27.9, 0.28.4, 0.28.6 0.28.7 0.28.11 0.28.13 0.28.19 0.30.0 0.30.1, 0.30.2 and 0.30.3 toolchains.' >&2; exit 64 ;;
esac
shift
usage() { echo "Usage: etas-${label}-official-container.sh {prepare|build|register-existing|verify}" >&2; }
if [[ $# -ne 1 ]]; then usage; exit 64; fi
compose=(docker compose --env-file /dev/null --file "${project_root}/compose.yaml" --file "${project_root}/config/etas-${label}-official-compose.yaml")
bootstrap="/workspace/scripts/etas-${label}-official-cli-bootstrap.py"
bootstrap_arguments=()
if [[ "$label" == 0271 || "$label" == 0273 || "$label" == 0275 || "$label" == 0276 || "$label" == 0279 || "$label" == 0284 || "$label" == 0286 || "$label" == 0287 || "$label" == 02811 || "$label" == 02813 || "$label" == 02819 || "$label" == 0300 || "$label" == 0301 || "$label" == 0302 || "$label" == 0303 ]]; then
    bootstrap="/workspace/scripts/etas-installed-sdk-bootstrap.py"
    bootstrap_arguments=("$label")
    compose+=(--project-name "nomo-sdk-$label")
fi
binary_profile=release
case "$1" in
    prepare)
        exec "${compose[@]}" --profile networked run --rm --no-deps --tty=false dependency \
            python3 -B "$bootstrap" ${bootstrap_arguments[@]+"${bootstrap_arguments[@]}"} prepare ;;
    build)
        build_resources="${project_root}/config/etas-${label}-build-compose.yaml"
        if [[ -f "$build_resources" ]]; then compose+=(--file "$build_resources"); fi
        exec "${compose[@]}" run --rm --no-deps --tty=false dev python3 -B "$bootstrap" ${bootstrap_arguments[@]+"${bootstrap_arguments[@]}"} build ;;
    verify)
        exec "${compose[@]}" run --rm --no-deps --tty=false dev python3 -B "$bootstrap" ${bootstrap_arguments[@]+"${bootstrap_arguments[@]}"} "$1" ;;
    register-existing)
        exec "${compose[@]}" run --rm --no-deps --tty=false dev \
            python3 -B "$bootstrap" ${bootstrap_arguments[@]+"${bootstrap_arguments[@]}"} register-existing --binary "/home/nomo/.cargo/${target}/target/${binary_profile}/etas" ;;
    *) usage; exit 64 ;;
esac
