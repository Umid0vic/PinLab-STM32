# Browser ARM compiler experiment

PinLab can compile ARM Cortex-M3 firmware in a browser with WebAssembly. This experiment uses [microbit-clang-wasm 21.11.0-alpha.1](https://github.com/carlosperate/microbit-clang-wasm), which contains LLVM Clang, LLD and LLVM utilities. The compiler builds PinLab's existing C sources and uses the existing STM32 memory maps and startup code.

## Run the compiler tests

Install Node.js 24 and npm. From this directory, run:

```sh
npm ci
npm test
```

The tests compile all 23 numbered examples, 57 additional course and breadboard examples, a multi-file HAL project, and an arithmetic example for Cortex-M3. They also check invalid C. They also check the ELF header on each executable.

To check the firmware with the native PinLab emulator, first build the Docker image at the project root.

```sh
docker compose build
```

Return to this directory. Create a test directory and generate the firmware files.

```sh
mkdir -p /tmp/pinlab-compiler-test
PINLAB_COMPILER_TEST_DIR=/tmp/pinlab-compiler-test npm test
```

Run the reference tests in Docker.

```sh
docker run --rm -i \
  -v /tmp/pinlab-compiler-test:/fixtures:ro \
  pinlab-stm32-simulator python - /fixtures < verify_firmware.py
```

## Prepare static browser assets

```sh
node prepare.mjs /tmp/pinlab-browser-compiler-assets
```

The build script copies the JavaScript modules, compressed compiler, resources, HAL sources, and license files. The browser loader uses `DecompressionStream` to decompress the assets. The largest file is approximately 22.2 MB. Each file fits the Cloudflare 25 MiB static asset limit.

Import the loader from the directory that your static server makes available.

```js
import { loadCompiler } from './compiler/browser.mjs'
const compiler = await loadCompiler()
const { elf, warnings } = await compiler.compile(source, projectFiles ?? null)
```

Use a web worker for the compiler to keep the application responsive. A worker also lets the application stop a long compile.

## Arithmetic support

`runtime/compiler_rt.o.gz` contains the software arithmetic helpers that the native PinLab compiler already uses. Zig 0.13.0 built these helpers for Cortex-M3. The included MIT license applies to this object.

The micro:bit package contains a runtime for Cortex-M4. The experiment links the Cortex-M3 object to support floating-point and 64-bit arithmetic on the STM32F103C8. To rebuild the object, use the existing PinLab image:

```sh
docker run --rm pinlab-stm32-simulator \
  python -c 'from engine.compiler import _compiler_rt; import sys; sys.stdout.buffer.write(_compiler_rt())' \
  | gzip -n -9 > runtime/compiler_rt.o.gz
```

## Verification results

On the development Mac, a clean Chromium session compiled a lab program in approximately 923 ms. The first HAL build took approximately 2.7 s. A Node.js test compiled subsequent lab and HAL examples in approximately 60–150 ms. The Chromium test used a local static server. The Node.js tests use assets on the local filesystem.

All 23 numbered and 57 additional examples compiled. The multi-file Cube sample compiled successfully. All 23 numbered examples executed in the native reference emulator without an execution error for a 100 ms run. The arithmetic program produced `5 1250000000` from software floating-point and 64-bit division. The invalid C program returned a compiler error.

LLVM, the package JavaScript, the sysroot, Zig runtime helpers, and STM32 HAL use their respective upstream licenses. The packaging script includes their available license files.
