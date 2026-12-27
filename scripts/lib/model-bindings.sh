# Transport between the Etas provider picker and the Host. A URL owns its
# credential. Only catalog metadata and the project selection go into argv.
# Prefer the native utility on systems that ship both implementations.
nomo_sha256() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum; else shasum -a 256; fi
}

nomo_bindings_init() {
    binding_origin=${1%/}
    binding_explicit_url=${NOMO_MODEL_BASE_URL:-}
    binding_root=$2
    binding_catalog=$2/config/model-catalog.json
    binding_ark=https://ark.cn-beijing.volces.com/api/coding/v3
    binding_minimax=https://api.minimax.cn/v1
    binding_original_file=${NOMO_MODEL_API_KEY_FILE:-}
    binding_original_key=${NOMO_MODEL_API_KEY:-}
    binding_original_model=${NOMO_MODEL_NAME:-}
    binding_providers=${XDG_CONFIG_HOME:-$HOME/.config}/nomo/providers
    nomo_catalog_load
}

nomo_provider_dir() {
    local digest
    digest=$(printf '%s' "$1" | nomo_sha256)
    printf '%s/%s' "$binding_providers" "${digest%% *}"
}

nomo_key_source() {
    local managed
    managed="$(nomo_provider_dir "$1")/key"
    binding_file=''
    binding_key=''
    if [[ -s "$managed" ]]; then
        binding_file=$managed
    elif [[ "$1" == "$binding_origin" && -n "$binding_original_file$binding_original_key" ]]; then
        binding_file=$binding_original_file
        binding_key=$binding_original_key
    elif [[ "$1" == "$binding_ark" ]]; then
        binding_key=${ARK_API_KEY:-}
        binding_file=${ARK_API_KEY_FILE:-}
        if [[ -z "$binding_key$binding_file" ]]; then binding_file=$HOME/API/ark; fi
    elif [[ "$1" == "$binding_minimax" ]]; then
        binding_key=${MINIMAX_API_KEY:-}
        binding_file=${MINIMAX_API_KEY_FILE:-}
        if [[ -z "$binding_key$binding_file" ]]; then binding_file=$HOME/API/minimax; fi
    fi
    if [[ -n "$binding_file" ]]; then
        [[ -f "$binding_file" && -r "$binding_file" && -s "$binding_file" ]]
    else
        [[ -n "$binding_key" ]]
    fi
}

nomo_catalog_load() {
    local ark=false minimax=false origin=false metadata saved=()
    if nomo_key_source "$binding_ark"; then ark=true; fi
    if nomo_key_source "$binding_minimax"; then minimax=true; fi
    case "$binding_origin" in
        "$binding_ark") origin=$ark ;;
        "$binding_minimax") origin=$minimax ;;
        *) if nomo_key_source "$binding_origin"; then origin=true; fi ;;
    esac
    for metadata in "$binding_providers"/*/provider.json; do
        if [[ -s "$metadata" ]] && nomo_key_source "$(jq -er .service "$metadata")"; then
            saved+=("$metadata")
        fi
    done
    binding_menu=$(jq -cs --arg origin "$binding_origin" --arg model "$binding_original_model" \
        --arg ark "$binding_ark" --arg minimax "$binding_minimax" --argjson a "$ark" --argjson m "$minimax" --argjson current "$origin" '
        .[0] as $catalog |
        def preset($name; $url; $active; $hint):
            {title:$name, service:$url, key_hint:$hint,
             models:(if $active or ($url == $origin and $current) then $catalog[$url] // [$model] else [] end)};
        [preset("Volcengine Ark · Coding Plan"; $ark; $a; "~/API/ark"),
         preset("MiniMax · China"; $minimax; $m; "~/API/minimax"),
         preset("DeepSeek"; "https://api.deepseek.com"; false; "API key"),
         preset("Kimi · China"; "https://api.moonshot.cn/v1"; false; "API key"),
         preset("Kimi · International"; "https://api.moonshot.ai/v1"; false; "API key"),
         preset("MiniMax · International"; "https://api.minimax.io/v1"; false; "API key"),
         preset("Volcengine Ark · Platform"; "https://ark.cn-beijing.volces.com/api/v3"; false; "API key")] as $builtins |
        (if any($builtins[]; .service == $origin) then $builtins
         else [preset($origin; $origin; $current; "Launch settings")] + $builtins end) as $defaults |
        reduce .[1:][] as $entry ($defaults;
            if any(.[]; .service == $entry.service) then map(if .service == $entry.service then $entry else . end)
            else . + [$entry] end)' "$binding_catalog" ${saved[@]+"${saved[@]}"})
    binding_args=(--gui-providers "$binding_menu")
}

nomo_catalog_for() {
    jq -r --arg url "$1" '[.[] | select(.service == $url) | .models[]] | join(",")' <<< "$binding_menu"
}

nomo_binding_open() {
    local digest
    digest=$(printf '%s\0%s' "$1" "$binding_origin" | nomo_sha256)
    binding_project_key=${digest%% *}
    binding_path=$2/$binding_project_key.json
    binding_service=$binding_origin
    binding_model=''
    if [[ -s "$binding_path" ]]; then
        binding_service=$(jq -er '.service' "$binding_path")
        binding_model=$(jq -er '.model' "$binding_path")
    elif [[ -z "$binding_explicit_url" ]] && ! nomo_key_source "$binding_origin"; then
        binding_service=$(jq -r --arg origin "$binding_origin" 'first(.[] | select(.models | length > 0) | .service) // $origin' <<< "$binding_menu")
    fi
    if [[ -z "$binding_model" && ( "$binding_service" != "$binding_origin" || -s "$(nomo_provider_dir "$binding_service")/key" ) ]]; then
        binding_model=$(jq -r --arg url "$binding_service" '.[] | select(.service == $url) | .models[0]' <<< "$binding_menu")
    fi
    if nomo_key_source "$binding_service"; then
        if [[ -n "$binding_file" ]]; then binding_key=$(< "$binding_file"); fi
    else
        binding_key=''
    fi
}

nomo_binding_select() {
    local tmp
    mkdir -p -- "${binding_path%/*}"
    tmp=$(mktemp "$binding_path.XXXXXXXX")
    jq -cn --arg service "$binding_service" --arg model "$binding_model" '{service:$service,model:$model}' > "$tmp"
    mv -f -- "$tmp" "$binding_path"
}

# A completed workbench returns [session, model, service]. Only non-secret
# preferences survive a later cold start. The session ID is for this reopen.
nomo_binding_save() {
    local choice
    choice=$(jq -ces 'select(length == 1) | .[0] | select(type == "array" and length == 3)
        | select(all(.[]; type == "string" and length > 0 and (test("[[:cntrl:]]") | not)))
        | select(.[0] | test("^native-[0-9]+$"))' "$1") || return 1
    binding_service=$(jq -r '.[2]' <<< "$choice")
    jq -e --arg url "$binding_service" 'any(.[]; .service == $url)' <<< "$binding_menu" >/dev/null || return 1
    nomo_key_source "$binding_service" || return 1
    binding_session=$(jq -r '.[0]' <<< "$choice")
    binding_model=$(jq -r '.[1]' <<< "$choice")
    nomo_binding_select
}

# Both front ends collect the key in the offline Etas form. Only a blank
# model list requests discovery. Keep all provisional data private until the
# user selects a default model. Reuse a key only for its original URL.
nomo_provider_setup() {
    local endpoint=$1 stage record dir status=0 mode=new url file presets=''
    mkdir -p -m 700 -- "$binding_providers"
    stage=$(mktemp -d "$binding_providers/.setup-XXXXXXXX")
    record=$(jq -c --arg url "$endpoint" 'first(.[] | select(.service == $url)) // {}' <<< "$binding_menu")
    if [[ -n "$endpoint" ]] && nomo_key_source "$endpoint"; then
        mode=reuse
    elif [[ "${2:-}" == startup && -z "$binding_explicit_url" && ! -s "$binding_path" ]]; then
        mode=choose
        presets=$binding_menu
    fi
    "$binding_root/scripts/nomo-runtime" --configure-provider "$stage" \
        "$(jq -r '.title // ""' <<< "$record")" "$endpoint" "$mode" "$presets" || status=$?
    if [[ "$status" == 0 && -s "$stage/provider.json" ]]; then
        url=$(jq -er '.service' "$stage/provider.json")
        if [[ -s "$stage/key" ]]; then
            mode=new
        elif [[ "$mode" == reuse && "$url" == "$endpoint" ]]; then
            if [[ -n "$binding_file" ]]; then binding_key=$(< "$binding_file"); fi
            printf '%s' "$binding_key" > "$stage/key"
            jq --argjson saved "$record" '.key_hint = $saved.key_hint' "$stage/provider.json" > "$stage/selected.json"
            mv -f -- "$stage/selected.json" "$stage/provider.json"
        else
            status=1
        fi
        if [[ "$status" == 0 ]] && jq -e '.models | length == 0' "$stage/provider.json" >/dev/null; then
            jq -c --arg url "$url" --argjson saved "$record" '
                if $saved.service == $url and ($saved.models | length) > 0 then $saved.models else .[$url] // [] end' \
                "$binding_catalog" > "$stage/suggestions.json"
            "$binding_root/scripts/nomo-runtime" --discover-models "$stage" || status=$?
            if [[ -s "$stage/models.json" ]]; then
                jq -c --slurpfile ids "$stage/models.json" '.models = $ids[0]' "$stage/provider.json" > "$stage/selected.json"
                mv -f -- "$stage/selected.json" "$stage/provider.json"
            fi
        fi
        if [[ "$status" == 0 ]] && jq -e '.models | length > 0' "$stage/provider.json" >/dev/null; then
            binding_service=$url
            binding_model=$(jq -er '.models[0]' "$stage/provider.json")
            dir=$(nomo_provider_dir "$url")
            mkdir -p -m 700 -- "$dir"
            chmod 600 "$stage/key" "$stage/provider.json"
            if [[ "$mode" == new ]]; then mv -f -- "$stage/key" "$dir/key"; fi
            mv -f -- "$stage/provider.json" "$dir/provider.json"
            nomo_catalog_load
            nomo_binding_select
        fi
    fi
    for file in key provider.json catalog.json policy.json models.json suggestions.json selected.json; do
        if [[ -f "$stage/$file" ]]; then unlink "$stage/$file"; fi
    done
    rmdir "$stage"
    return "$status"
}

nomo_provider_resume() {
    local setup
    setup=$(jq -ces 'select(length == 1) | .[0] | select(length == 2 and (.[0] | test("^native-[0-9]+$")))' "$1")
    binding_session=$(jq -r '.[0]' <<< "$setup")
    nomo_provider_setup "$(jq -r '.[1]' <<< "$setup")"
}
