logos_root := env_var_or_default("LOGOS_ROOT", "/home/alpha/repos-devtool/LoGOs/.outline/worktree/spira-toolchain-tip")
upstream_go := env_var_or_default("UPSTREAM_GO", "/home/linuxbrew/.linuxbrew/bin/go")

export GOROOT := logos_root
export GOPATH := env_var_or_default("GOPATH", home_directory() / "go")
export GOCACHE := env_var_or_default("GOCACHE", cache_directory() / "spira" / "go-build")
export GOTOOLCHAIN := "local"
export PATH := logos_root / "bin" + ":" + env_var("PATH")

gate: toolchain sql-check build lint test web e2e slop

toolchain:
    env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE git -C "{{logos_root}}" merge-base --is-ancestor "$(cat .github/logos-revision)" HEAD

build:
    logos build ./...

lint:
    logos lint ./...

slop:
    sloplint check --mode threshold --strictness standard --fail-on major --root "{{justfile_directory()}}"

test:
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ -z "${SQLC_BIN:-}" ]]; then
        GOWORK=off go -C tools mod download
    fi
    logos test -race -count=1 ./...

[positional-arguments]
sql config="example/shop/sqlc.yaml":
    #!/usr/bin/env bash
    set -euo pipefail
    plugin_dir="$(mktemp -d /tmp/spira-sql-plugin.XXXXXXXX)"
    trap 'rm -rf -- "${plugin_dir:?}"' EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    logos build -o "$plugin_dir/sqlc-gen-spira" ./cmd/sqlc-gen-spira
    test -x "$plugin_dir/sqlc-gen-spira"
    config="$1"
    if [[ "$config" != /* ]]; then
        config="$PWD/$config"
    fi
    if [[ -n "${SQLC_BIN:-}" ]]; then
        sqlc=("$SQLC_BIN")
    else
        sqlc=(env GOWORK=off go -C tools tool sqlc)
    fi
    PATH="$plugin_dir:$PATH" "${sqlc[@]}" generate -f "$config"

sql-check:
    #!/usr/bin/env bash
    set -euo pipefail
    status=0
    rg --no-config -n -U --glob '*.lgo' --glob '!*.sql.lgo' \
        --glob '!/db/**' --glob '!/orm/**' --glob '!/migrate/**' \
        --glob '!/ai/session/**' --glob '!/ai/rag/**' \
        --glob '!/cmd/sqlc-gen-spira/gen.lgo' \
        '\bdb\s*\.\s*(Query|One|Exec)\b' . || status=$?
    case "$status" in
        0) printf 'sql-check: use generated queries instead of raw db calls\n' >&2; exit 1 ;;
        1) ;;
        *) printf 'sql-check: rg failed (exit %s)\n' "$status" >&2; exit "$status" ;;
    esac

    shop=example/shop
    scratch="$(mktemp -d /tmp/spira-sql-check.XXXXXXXX)"
    trap 'rm -rf -- "${scratch:?}"' EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    (
        cd "$shop"
        printf '%s\0' sqlc.yaml > "$scratch/sql-inputs"
        find db/migrations db/queries -name '.*' -prune -o \
            \( -type d -o -type l -o -name '*.sql' \) -print0 >> "$scratch/sql-inputs"
        while IFS= read -r -d '' input; do
            if [[ -L "$input" ]]; then
                printf 'sql-check: symlink is not a SQL input: %s\n' "$input" >&2
                exit 1
            fi
            if [[ -d "$input" ]]; then
                mkdir -p -- "$scratch/$input"
                continue
            fi
            if [[ ! -f "$input" ]]; then
                printf 'sql-check: expected a regular input file: %s\n' "$input" >&2
                exit 1
            fi
            cp --parents -- "$input" "$scratch"
        done < "$scratch/sql-inputs"
    )
    if [[ -n "${SQLC_BIN:-}" ]]; then
        sqlc=("$SQLC_BIN")
    else
        sqlc=(env GOWORK=off go -C tools tool sqlc)
    fi
    GOWORK=off "${sqlc[@]}" vet -f "$scratch/sqlc.yaml"
    just sql "$scratch/sqlc.yaml"
    diff -qr --no-dereference -- "$shop/db/store" "$scratch/db/store"
    unstaged="$(git --no-optional-locks diff --name-only -- '*.sql.lgo')"
    untracked="$(git --no-optional-locks ls-files --others --exclude-standard -- '*.sql.lgo')"
    if [[ -n "$unstaged$untracked" ]]; then
        printf 'sql-check: generated SQL files outside the index:\n%s\n%s\n' "$unstaged" "$untracked" >&2
        exit 1
    fi

web:
    cd frontend/test/fixtures/wasm/ticker && GOOS=js GOARCH=wasm logos build -o ../ticker.wasm ./
    cp "{{logos_root}}/lib/wasm/wasm_exec.js" frontend/test/fixtures/wasm/wasm_exec.js
    cd example/shop/catalog/islands/ticker && GOOS=js GOARCH=wasm logos build -o ../ticker.wasm ./
    pnpm --dir frontend install --frozen-lockfile
    pnpm --dir frontend run check
    mkdir -p frontend/public/islands && cp example/shop/catalog/islands/ticker.wasm frontend/public/islands/ticker.wasm && cp "{{logos_root}}/lib/wasm/wasm_exec.js" frontend/public/islands/wasm_exec.js
    pnpm --dir frontend run build

e2e:
    #!/usr/bin/env bash
    set -euo pipefail
    export SPIRA_E2E_DIR PLAYWRIGHT_BROWSERS_PATH=0
    if [[ -z "${SPIRA_E2E_DIR:-}" ]]; then
        SPIRA_E2E_DIR="$(mktemp -d "${TMPDIR:-/tmp}/spira-e2e.XXXXXXXX")"
        trap 'rm -rf -- "${SPIRA_E2E_DIR:?}"' EXIT
        trap 'exit 130' INT
        trap 'exit 143' TERM
    else
        mkdir -p -- "$SPIRA_E2E_DIR"
        SPIRA_E2E_DIR="$(cd -- "$SPIRA_E2E_DIR" && pwd -P)"
    fi
    pnpm --dir frontend install --frozen-lockfile
    (cd example/shop/catalog/islands/ticker && GOOS=js GOARCH=wasm logos build -o ../ticker.wasm ./)
    mkdir -p frontend/public/islands
    cp example/shop/catalog/islands/ticker.wasm frontend/public/islands/ticker.wasm
    cp "{{logos_root}}/lib/wasm/wasm_exec.js" frontend/public/islands/wasm_exec.js
    pnpm --dir frontend run build --outDir "$SPIRA_E2E_DIR/frontend/dist"
    logos build -o "$SPIRA_E2E_DIR/shop" ./example/shop
    logos build -o "$SPIRA_E2E_DIR/slot-parser" ./view/testdata/slot-parser/main.lgo
    "$SPIRA_E2E_DIR/slot-parser" "$SPIRA_E2E_DIR/slot-fixtures"
    pnpm --dir frontend exec playwright install --only-shell chromium
    pnpm --dir frontend exec playwright test

[positional-arguments]
eject out="":
    #!/usr/bin/env bash
    set -euo pipefail
    oracle_dir="$(mktemp -d "${TMPDIR:-/tmp}/spira-eject-oracle.XXXXXXXX")"
    oracle_dir="$(cd -- "$oracle_dir" && pwd -P)"
    up_cache="$(mktemp -d "$oracle_dir/upcache.XXXXXXXX")"
    up_cache="$(cd -- "$up_cache" && pwd -P)"
    eject_dir="${1:-${SPIRA_EJECT_DIR:-}}"
    keep_eject=1
    if [[ -z "$eject_dir" ]]; then
        eject_dir="$(mktemp -d "${TMPDIR:-/tmp}/spira-eject.XXXXXXXX")"
        keep_eject=0
    else
        mkdir -p -- "$eject_dir"
    fi
    eject_dir="$(cd -- "$eject_dir" && pwd -P)"
    cleanup() {
        rm -rf -- "${oracle_dir:?}" "${up_cache:?}"
        if (( keep_eject == 0 )); then
            rm -rf -- "${eject_dir:?}"
        fi
    }
    trap cleanup EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    SPIRA_EJECT_ORACLE_OUT="$oracle_dir/native.txt" logos test -count=1 -run '^TestEjectDeterministicRouteParity$' ./web
    logos eject -o "$eject_dir"
    (
        cd "$eject_dir"
        env -u GOROOT -u GOTOOLCHAIN GOCACHE="$up_cache" "{{upstream_go}}" build ./...
        SPIRA_EJECT_ORACLE_OUT="$oracle_dir/ejected.txt" env -u GOROOT -u GOTOOLCHAIN GOCACHE="$up_cache" "{{upstream_go}}" test -count=1 -run '^TestEjectDeterministicRouteParity$' ./web
    )
    diff -u -- "$oracle_dir/native.txt" "$oracle_dir/ejected.txt"

engines:
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ -z "${SQLC_BIN:-}" ]]; then
        GOWORK=off go -C tools mod download
    fi
    ./scripts/engines.sh logos test -tags engines -count=1 -v -run Engine ./db/... ./orm/... ./ai/session/... ./ai/rag/... ./migrate/... ./cmd/sqlc-gen-spira/... ./cmd/spira/...

stabilization:
    #!/usr/bin/env bash
    set -eu
    status=0
    if [[ -z "${SQLC_BIN:-}" ]]; then
        GOWORK=off go -C tools mod download
    fi
    logos test -race -count=1 ./client ./cmd/sqlc-gen-spira ./example/shop/cart ./migrate ./orm ./view || status=1
    pnpm --dir frontend exec vitest run test/slot-order.test.ts || status=1
    exit "$status"
