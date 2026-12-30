# Blood peripheral and circuit model

PinLab uses one import-free WebAssembly module for its production peripheral and numerical circuit models. Blood 0.0.22 is the pinned compiler. The compiled `peripherals.wasm` file is in the repository so regular Docker and browser builds do not need a Blood compiler.

## Model structure

| Source | Functions |
| --- | --- |
| `src/gpio.blood` | GPIO pin resolution, BSRR and BRR register operations, batch benchmark |
| `src/gpio_clock.blood` | GPIO port and driver states, ADC sequence and control, clocks, PWM, SysTick, UART status, NVIC requests |
| `src/serial.blood` | I²C/TMP102 and SPI/MCP3008 register transitions and device replies |
| `src/dma.blood` | DMA channel control, readiness, transfer widths, memory range checks, completion and interrupt flags |
| `src/circuit.blood` | Breadboard matrix factorization, voltage solve, diode convergence, capacitor substeps |

Python retains the register bank, peripheral queues and log messages, CPU memory access, and event scheduling. It calls the pure model functions through [`blood_runtime.py`](../blood_runtime.py). The native service uses Wasmtime. The browser worker uses the JavaScript WebAssembly runtime through `blood-bridge.mjs`. The breadboard builds circuit topology in JavaScript and solves the numerical model directly in WebAssembly.

The runtime reuses identical results for selected pure register operations. The GPIOB read cache changes when virtual-time signals or relevant registers change. This prevents unnecessary WebAssembly calls during repeated firmware polls.

## Rebuild the model

Install Blood 0.0.22, Node.js 22 or later, and a compatible LLVM `wasm-ld` (version 23 recommended). Run this command from the repository root.

```sh
engine/blood/build.sh
```

The script runs the Blood compiler checks, tests, and lint before it builds the WebAssembly module. It also checks that the module has no imports. The build uses `--dev --opt 3` without ThinLTO. Blood 0.0.22 is pre-alpha.

An older LLVM 15 linker can use the supplied compatibility wrapper for that build mode. Set its executable path before you run the same build command.

```sh
PINLAB_LEGACY_WASM_LD=/path/to/wasm-ld \
BLOOD_WASM_LD="$PWD/engine/blood/legacy-wasm-ld" \
engine/blood/build.sh
```

## Verify the model

The Blood package contains 20 tests. The native engine suite includes additional bridge tests for unsigned values, 64-bit time arguments, concurrent native instances, and the GPIOB cache. Frontend tests exercise the real Blood circuit solver.

```sh
docker compose build
docker compose run --rm --no-deps simulator python -m unittest discover -s engine -t .
npm test --prefix web
```

The migration matched 69,632 GPIO, timers, ADC, clock and interrupt cases, 32,000 serial-bus operations, 20,000 DMA cases, and 2,400 randomized circuit frames against the previous model. All 92 complete firmware frames from the 23 numbered examples also matched the reference simulator. See the [browser runtime tests](../../experiments/browser-runtime/README.md) for the combined toolchain and browser checks.

The [Blood license](BLOOD-LICENSE.txt) applies to the portions of the Blood runtime in this module.
