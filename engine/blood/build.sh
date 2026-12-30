#!/bin/bash
# Build the one production module consumed by both simulator runtimes.
set -euo pipefail
cd "$(dirname "$0")"
blood check
blood test
blood lint
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/pinlab-peripherals.XXXXXX")
out="$build_dir/peripherals.wasm"
trap 'rm -rf "$build_dir"' EXIT
blood build pinlab_peripherals --target wasm32-unknown-unknown --emit cdylib --dev --opt 3 -o "$out"
node --input-type=module - "$out" <<'JS'
import { readFileSync } from 'node:fs'
const module = new WebAssembly.Module(readFileSync(process.argv[2]))
if (WebAssembly.Module.imports(module).length) throw Error('Blood module must not import host functions')
console.log(`Verified ${WebAssembly.Module.exports(module).length} WebAssembly exports.`)
JS
mv "$out" peripherals.wasm
