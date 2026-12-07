# Nomo

Nomo is a coding agent built with [ETAS](https://github.com/etas-project/etas). It runs in a terminal, works with a project directory, and saves conversations locally.

## Requirements

- Docker with Compose, running Linux/arm64 containers (for example, Docker Desktop on Apple Silicon)
- Git, Python 3, and `jq`
- An API key for MiniMax or another OpenAI-compatible model provider

## Install

Clone the repository and prepare the Docker image and the pinned ETAS SDK:

```sh
git clone https://github.com/hrtan99/nomo.git
cd nomo

docker volume create nomo-cargo-0230-20261126-f904fa0
./scripts/container-build.sh
./scripts/etas-0300-official-container.sh prepare
./scripts/etas-0300-official-container.sh build
./scripts/etas-0300-official-container.sh verify
```

The preparation step downloads the pinned sources, Cargo dependencies and Rust 1.95 toolchain. The release build runs offline. Nomo uses Etas 0.30.0 with std 0.14.0.

## Configure a model

For a mainland China MiniMax account, set your API key in the shell:

```sh
export MINIMAX_API_KEY='YOUR_API_KEY'
```

Nomo uses `https://api.minimax.cn/v1` and `MiniMax-M3.1-Flash` by default. For another OpenAI-compatible provider, set its endpoint, model, and key instead:

```sh
export NOMO_MODEL_BASE_URL='https://YOUR_PROVIDER/v1'
export NOMO_MODEL_NAME='YOUR_MODEL'
export NOMO_MODEL_API_KEY='YOUR_API_KEY'
```

You can use `NOMO_MODEL_API_KEY_FILE` instead of `NOMO_MODEL_API_KEY` to read the key from a local file.

## Run

Open an existing project directory:

```sh
./scripts/nomo /path/to/project
```

Or start the terminal interface:

```sh
./gui/run /path/to/project
```

Type a coding request and review any prompts before Nomo changes files or runs commands. The first launch builds the application image; later launches reuse it when possible.

To resume a project conversation:

```sh
./scripts/nomo /path/to/project --resume
# Or use the terminal interface:
./gui/run /path/to/project --resume
```

Use `/help` inside Nomo or `./scripts/nomo --help` for available commands. Use `/quit` to exit the CLI and `Ctrl+Q` to exit the terminal interface.

Conversations are saved under `${XDG_STATE_HOME:-~/.local/state}/nomo/native` by default. Set `NOMO_NATIVE_STATE` to use a different directory.
