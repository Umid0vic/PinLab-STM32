# Browser ARM compiler

PinLab compiles ARM Cortex-M3 firmware in the browser with [microbit-clang-wasm 21.11.0-alpha.1](https://github.com/carlosperate/microbit-clang-wasm), which contains LLVM Clang, LLD and LLVM utilities. The compiler builds C sources with the STM32 memory map and startup code.

## Run the compiler tests

Install Node.js 22.12 or later and npm. From the repository root, run:

```sh
npm ci
npm run test:compiler
```

The tests compile all 23 numbered examples, 57 additional course and breadboard examples, a multi-file HAL project, and an arithmetic example for Cortex-M3. They check the ELF header on each executable and verify project header limits and invalid C diagnostics.

To save the firmware and verify it with the JavaScript simulator, run the following commands on macOS or Linux.

```sh
mkdir -p /tmp/pinlab-compiler-test
PINLAB_COMPILER_TEST_DIR=/tmp/pinlab-compiler-test npm run test:compiler
node experiments/browser-compiler/verify-firmware.mjs /tmp/pinlab-compiler-test
```

On Windows, use a temporary directory on your computer and set `PINLAB_COMPILER_TEST_DIR` with your shell.

## Prepare static browser assets

```sh
npm run build
```

The build prepares the JavaScript modules, compressed compiler, resources, HAL sources, and license files. The browser loader uses `DecompressionStream` to decompress the assets. The largest file is approximately 22.2 MB. Each file fits the Cloudflare 25 MiB static asset limit.

The worker loads the compiler module from its static assets.

```js
import { loadCompiler } from '../compiler/browser.mjs'
const compiler = await loadCompiler()
const { elf, warnings } = await compiler.compile(source, projectFiles ?? null)
```

The virtual filesystem gives Clang access to the project and the supplied compiler resources. A dedicated worker keeps the interface responsive.

## Arithmetic support

`runtime/compiler_rt.o.gz` contains Cortex-M3 software arithmetic helpers. Zig 0.13.0 built these helpers. The included MIT license applies to this object.

The micro:bit package contains a runtime for Cortex-M4. PinLab links the Cortex-M3 object to support floating-point and 64-bit arithmetic on the STM32F103C8. To rebuild the object, install standalone Zig 0.13.0 and run:

```sh
node experiments/browser-compiler/rebuild-runtime.mjs
```

The rebuild script accepts an optional path to the Zig executable. It checks the compiler version and the ARM ELF object before it replaces the compressed artifact.

## Verification results

All 23 numbered and 57 additional examples compiled. The multi-file Cube sample compiled successfully. All 24 generated firmware files, including the arithmetic example, executed in the JavaScript and Blood simulator. The arithmetic program produced `5 1250000000` from software floating-point and 64-bit division. The invalid C program returned a compiler error.

LLVM, the package JavaScript, the sysroot, Zig runtime helpers, and STM32 HAL use their respective upstream licenses. The packaging script includes their available license files.
