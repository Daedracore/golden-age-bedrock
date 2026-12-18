#!/usr/bin/env bash
# Use a disposable Bedrock Dedicated Server directory and an existing pilot file.
set -euo pipefail
bds=$(realpath "$1")
pilot=$(realpath "$2")
cd "$(dirname "$0")"
target="$bds/behavior_packs/goldenrockwriter"
mkdir -p "$target"/{scripts,dimensions} "$bds/worlds/GoldenrockWriter"
unzip -p "$pilot" manifest.json > "$target/manifest.json"
unzip -p "$pilot" dimensions/beta_test.json > "$target/dimensions/beta_test.json"
cp benchmark.js "$target/scripts/main.js"
cp volumes.mjs "$target/scripts/volumes.js"
python3 fixture.py "$pilot" "$target/scripts/fixture.js"
echo '[{"pack_id":"9352a117-63eb-4e36-99b1-a6c793647ef2","version":[0,1,0]}]' > "$bds/worlds/GoldenrockWriter/world_behavior_packs.json"
printf '%s\n' 'level-name=GoldenrockWriter' 'allow-cheats=true' 'online-mode=false' 'server-port=19160' 'server-portv6=19161' 'content-log-file-enabled=true' 'emit-server-telemetry=false' > "$bds/server.properties"
