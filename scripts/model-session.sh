#!/usr/bin/env bash
set -euo pipefail

readonly project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
if [[ $# -lt 2 ]]; then
    echo 'Usage: model-session.sh init|save|continue|show EXISTING_DEMO_DIRECTORY [model-session arguments]' >&2
    exit 64
fi
readonly action="$1"
case "$action" in
    init) profile=session-demo-create; service=dev; flow=model_session_admin ;;
    show) profile=session-demo-existing; service=dev; flow=model_session_admin ;;
    save|continue) profile=model-session; service=model-integration; flow=model_session ;;
    *) echo 'Expected init, save, continue or show.' >&2; exit 64 ;;
esac
if [[ ! -d "$2" || -L "$2" ]]; then
    echo 'An explicitly created, non-symlink model demo directory is required.' >&2
    exit 64
fi
readonly demo_directory="$(cd -- "$2" && pwd -P)"
shift 2
# This launcher wires mounts/profiles only; runtime decisions remain in Etas.
# Model work uses an already available approved gateway, never provisions it.
export NOMO_MODEL_SESSION_DIR="$demo_directory"
exec docker compose --file "${project_root}/compose.yaml" \
    --file "${project_root}/config/model-session-compose.yaml" \
    run --rm --no-deps --tty=false "$service" \
    etas run /workspace --flow "$flow" --profile "$profile" --allow-effects \
    --args "$action" "$@"
